/**
 * 广告位配置校验（纯函数）：空值只提示不阻断，非法/占位值不允许拉起广告。
 */
export interface AdsConfigShape {
  readonly revive: string;
  readonly boost: string;
}

export interface AdsConfigValidation {
  /** false 表示配置结构非法（例如字段不是字符串），启动时提示但不阻断进入游戏 */
  readonly ok: boolean;
  /** 面向开发/运营的提示，空值也在此列出 */
  readonly issues: readonly string[];
  readonly config: AdsConfigShape;
}

const MOCK_PREFIX = 'mock-';

function normalize(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function validateAdsConfig(raw: unknown): AdsConfigValidation {
  const issues: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      issues: ['configs/ads.json 缺失或不是对象，广告入口将全部走金币/道具兜底'],
      config: { revive: '', boost: '' },
    };
  }
  const data = raw as Record<string, unknown>;
  const revive = normalize(data.revive);
  const boost = normalize(data.boost);
  if (typeof data.revive !== 'undefined' && typeof data.revive !== 'string') {
    issues.push('revive 必须是字符串广告位 ID');
  }
  if (typeof data.boost !== 'undefined' && typeof data.boost !== 'string') {
    issues.push('boost 必须是字符串广告位 ID');
  }
  if (revive.startsWith(MOCK_PREFIX) || boost.startsWith(MOCK_PREFIX)) {
    issues.push('广告位 ID 不能使用 mock- 占位值');
  }
  if (revive.length === 0) {
    issues.push('revive 未配置：复活广告入口置灰，走 50 金币兜底');
  }
  if (boost.length === 0) {
    issues.push('boost 未配置：增益广告入口置灰，走 30 金币或道具兜底');
  }
  return { ok: issues.length === 0, issues, config: { revive, boost } };
}
