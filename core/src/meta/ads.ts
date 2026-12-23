/**
 * 激励视频频控与降级规则（纯函数，便于单测与落存档）。
 *
 * 口径以《玩法规格补充说明 v1.0》为准：
 * - 复活：单局 1 次；洗牌 / +3 槽共享单局 2 次；单局总计 3 次；
 * - 每日 20 次，按设备本地日期单调比较重置（回拨不重置，前拨视为新一天）；
 * - 未看完广告不发奖、不计次数、不占额度；
 * - 广告不可用（无填充/超时/SDK 未就绪）时走金币降级：复活 50、增益 30。
 */

export type RewardPlacement = 'revive' | 'boost_shuffle' | 'boost_slots';
export type AdPlacement = 'revive' | 'boost';

export interface AdRules {
  readonly revivePerRun: number;
  readonly boostPerRun: number;
  readonly totalPerRun: number;
  readonly dailyLimit: number;
}

export const DEFAULT_AD_RULES: AdRules = {
  revivePerRun: 1,
  boostPerRun: 2,
  totalPerRun: 3,
  dailyLimit: 20,
};

/** 广告不可用时的金币降级价 */
export const DEGRADE_COSTS: Readonly<Record<RewardPlacement, number>> = {
  revive: 50,
  boost_shuffle: 30,
  boost_slots: 30,
};

export interface RunAdUsage {
  readonly revive: number;
  readonly boost: number;
  readonly total: number;
}

export interface DailyAdUsage {
  readonly date: string;
  readonly usedToday: number;
}

export type AdDenyReason = 'daily_limit' | 'run_total_limit' | 'placement_limit';

export interface AdDecision {
  readonly allowed: boolean;
  readonly reason?: AdDenyReason;
}

export type AdSource = 'ad' | 'none';

export interface AdPlaybackResult {
  /** 只有完整看完才发奖；未看完不发、不计次 */
  readonly granted: boolean;
  readonly source: AdSource;
}

export function emptyRunAdUsage(): RunAdUsage {
  return { revive: 0, boost: 0, total: 0 };
}

/**
 * 每日计数归一：只有「当前日期 > 存档日期」才重置；
 * 回拨（当前日期更早）保持原计数，避免来回改时间刷额度。
 */
export function normalizeDaily(daily: DailyAdUsage, today: string): DailyAdUsage {
  const used = clampInt(daily.usedToday, 0, DEFAULT_AD_RULES.dailyLimit);
  if (daily.date >= today) {
    return { date: daily.date, usedToday: used };
  }
  return { date: today, usedToday: 0 };
}

export function placementOf(kind: RewardPlacement): AdPlacement {
  return kind === 'revive' ? 'revive' : 'boost';
}

export function degradeCost(kind: RewardPlacement): number {
  return DEGRADE_COSTS[kind];
}

export function evaluateAd(
  kind: RewardPlacement,
  run: RunAdUsage,
  dailyRaw: DailyAdUsage,
  today: string,
  rules: AdRules = DEFAULT_AD_RULES,
): AdDecision {
  const daily = normalizeDaily(dailyRaw, today);
  if (daily.usedToday >= rules.dailyLimit) {
    return { allowed: false, reason: 'daily_limit' };
  }
  if (run.total >= rules.totalPerRun) {
    return { allowed: false, reason: 'run_total_limit' };
  }
  const placement = placementOf(kind);
  if (placement === 'revive' && run.revive >= rules.revivePerRun) {
    return { allowed: false, reason: 'placement_limit' };
  }
  if (placement === 'boost' && run.boost >= rules.boostPerRun) {
    return { allowed: false, reason: 'placement_limit' };
  }
  return { allowed: true };
}

export function recordAdUse(
  kind: RewardPlacement,
  run: RunAdUsage,
  dailyRaw: DailyAdUsage,
  today: string,
): { run: RunAdUsage; daily: DailyAdUsage } {
  const daily = normalizeDaily(dailyRaw, today);
  const placement = placementOf(kind);
  return {
    run: {
      revive: run.revive + (placement === 'revive' ? 1 : 0),
      boost: run.boost + (placement === 'boost' ? 1 : 0),
      total: run.total + 1,
    },
    daily: { date: daily.date, usedToday: Math.min(DEFAULT_AD_RULES.dailyLimit, daily.usedToday + 1) },
  };
}

/** 播放结果 -> 是否发放权益；未看完不发奖，改由金币降级出口接手 */
export function resolveRewardedPlayback(filled: boolean): AdPlaybackResult {
  return { granted: filled, source: filled ? 'ad' : 'none' };
}

/** 金币是否够走降级出口 */
export function canPayDegrade(kind: RewardPlacement, coins: number): boolean {
  return coins >= degradeCost(kind);
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.floor(value)));
}
