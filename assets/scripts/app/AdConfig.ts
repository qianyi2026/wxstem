/**
 * 广告位配置：从 assets/resources/configs/ads.json 读取（源文件 configs/ads.json）。
 *
 * 提审前必须填入微信后台创建的真实广告位 ID；留空时所有广告入口置灰，
 * 自动走金币 / 道具兜底，不报错、不卡死（R1 D-02）。
 */
import { JsonAsset, resources } from 'cc';
import { validateAdsConfig } from '../generated/core/index';
import type { RewardPlacement } from '../generated/core/index';

export interface AdsConfig {
  readonly revive: string;
  readonly boost: string;
}

const EMPTY_CONFIG: AdsConfig = { revive: '', boost: '' };

let config: AdsConfig = EMPTY_CONFIG;
let loaded = false;
let loading: Promise<AdsConfig> | null = null;
let issues: string[] = [];

/** 只接受非空且非 mock 的广告位 ID，避免把占位值带到真机 */
export function isRealAdUnit(id: string): boolean {
  const value = id.trim();
  return value.length > 0 && !value.startsWith('mock-');
}

export function adUnitIdFor(placement: RewardPlacement): string {
  return placement === 'revive' ? config.revive : config.boost;
}

export function hasAdUnit(placement: RewardPlacement): boolean {
  return isRealAdUnit(adUnitIdFor(placement));
}

/** 启动告警文案（空值只提示不阻断） */
export function getAdConfigIssues(): readonly string[] {
  return issues;
}

export function loadAdConfig(): Promise<AdsConfig> {
  if (loaded) {
    return Promise.resolve(config);
  }
  if (loading) {
    return loading;
  }
  loading = new Promise<AdsConfig>((resolve) => {
    resources.load('configs/ads', JsonAsset, (err, asset) => {
      if (!err && asset) {
        const validation = validateAdsConfig(asset.json);
        config = validation.config;
        issues = [...validation.issues];
      } else {
        issues = ['configs/ads.json 未找到：广告入口全部走金币/道具兜底'];
      }
      if (issues.length > 0) {
        console.warn(`[ads] ${issues.join('；')}`);
      }
      loaded = true;
      loading = null;
      resolve(config);
    });
  });
  return loading;
}
