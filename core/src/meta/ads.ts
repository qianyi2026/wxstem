/**
 * 激励视频频控规则（纯函数，便于单测与落存档）。
 *
 * 策划口径：
 * - 复活：单局 1 次；
 * - 局内增益（洗牌 / +3 槽位）：单局 2 次；
 * - 单局激励视频总计 3 次；
 * - 每日另有总频控，写入本地存档；
 * - 无广告填充时走保底：仍然发放本次权益（source=fallback），保证玩家有出口。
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

export type AdSource = 'ad' | 'fallback';

export interface AdPlaybackResult {
  readonly granted: boolean;
  readonly source: AdSource;
}

export function emptyRunAdUsage(): RunAdUsage {
  return { revive: 0, boost: 0, total: 0 };
}

export function normalizeDaily(daily: DailyAdUsage, today: string): DailyAdUsage {
  return daily.date === today ? daily : { date: today, usedToday: 0 };
}

export function placementOf(kind: RewardPlacement): AdPlacement {
  return kind === 'revive' ? 'revive' : 'boost';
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
    daily: { date: daily.date, usedToday: daily.usedToday + 1 },
  };
}

/**
 * 播放结果 -> 是否发放权益。
 * 没有填充也算发放（保底出口），但埋点侧会以 source=fallback 区分。
 */
export function resolveRewardedPlayback(filled: boolean): AdPlaybackResult {
  return { granted: true, source: filled ? 'ad' : 'fallback' };
}
