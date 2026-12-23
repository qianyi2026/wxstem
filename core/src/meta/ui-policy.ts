/**
 * 页面层可测策略（纯函数）：把 D-01 / D-04 / D-05 / D-08 / D-12 的判定从 cc 页面里抽出来。
 */

export type RewardedOutcome = 'watched' | 'closed' | 'unavailable';

/** 广告结果对当前操作的影响：发奖 / 金币兜底 / 原地重试（未看完不扣费） */
export type AdOutcomeAction = 'grant' | 'charge_coins' | 'retry';

/**
 * D-01：只有 watched 发奖；unavailable 且金币足够才允许金币兜底；
 * closed 一律 retry（不扣金币、不执行效果）。
 */
export function planAdOutcome(status: RewardedOutcome, coins: number, fallbackCost: number): AdOutcomeAction {
  if (status === 'watched') {
    return 'grant';
  }
  if (status === 'unavailable' && coins >= fallbackCost) {
    return 'charge_coins';
  }
  return 'retry';
}

/** D-04 / D-05：只有进行中的对局离开时才需要二次确认 */
export function shouldConfirmLeave(status: 'playing' | 'won' | 'lost'): boolean {
  return status === 'playing';
}

/** D-08：失败页槽位上限文案（7 或 10） */
export function failSlotHint(capacity: number): string {
  const value = Number.isFinite(capacity) ? Math.max(1, Math.floor(capacity)) : 7;
  return `收纳槽放满 ${value} 个就结束本局`;
}

/** D-12：三颗星的点亮状态，未达成用描边 */
export function starStates(stars: number): readonly boolean[] {
  const filled = Math.min(3, Math.max(0, Math.floor(stars)));
  return [filled >= 1, filled >= 2, filled >= 3];
}
