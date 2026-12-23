/**
 * 经济与星级口径（纯 TS）。
 *
 * 金币数值以《玩法规格补充说明 v1.0》Q-07 / Q-08 为准：
 * - 初始金币 100、初始道具 撤回 2 / 洗牌 1 / 移出 1；
 * - 首通 1★/2★/3★ = 20/30/40，重玩通关固定 10；
 * - 首通 2★ 及以上额外 1 个随机道具，爽关（每 5 关）再 +1；
 * - 金币上限 999999，道具每种上限 99。
 *
 * 星级按 v1.1 R-02 的四条件累加：
 * - 复活后最高 1★（即便打出连击也不升）；
 * - 使用过任何局内道具（撤回/洗牌/移出，含库存与购买）为 1★；
 * - 干净通关（未用道具、未复活）为 2★；
 * - 再达成一次 ≥3 连击为 3★；
 * - 广告增益（洗牌/+3 槽）不计入「使用道具」，不降星。
 */
import type { ItemInventory, ItemKind } from './save';

export const INITIAL_COINS = 100;
export const MAX_COINS = 999999;
export const MAX_ITEM_COUNT = 99;
export const REPLAY_CLEAR_COINS = 10;
export const CLEAR_COINS: Readonly<Record<number, number>> = { 1: 20, 2: 30, 3: 40 };
export const INITIAL_ITEMS: ItemInventory = { undo: 2, shuffle: 1, remove: 1 };
export const ITEM_KINDS: readonly ItemKind[] = ['undo', 'shuffle', 'remove'];

/** 首通金币：按最终星级；重玩固定 10 */
export function clearCoins(stars: number, firstClear: boolean): number {
  if (!firstClear) {
    return REPLAY_CLEAR_COINS;
  }
  return CLEAR_COINS[clamp(stars, 1, 3)] ?? CLEAR_COINS[1] ?? 20;
}

export interface StarRunInput {
  /** 本局是否使用过复活（广告或金币降级） */
  readonly revived: boolean;
  /** 本局是否使用过局内道具（撤回/洗牌/移出，含购买与库存；广告增益不算） */
  readonly usedItem: boolean;
  /** 本局达成过的最大连击 */
  readonly maxCombo: number;
}

export const COMBO_TARGET = 3;

/** R-02：A 已通关为前提，B/C/D 逐级累加 */
export function starsForRun(input: StarRunInput): number {
  if (input.revived) {
    return 1;
  }
  if (input.usedItem) {
    return 1;
  }
  return input.maxCombo >= COMBO_TARGET ? 3 : 2;
}

/** 首通道具数量：2★ 及以上 1 个；爽关（关卡序号为 5 的倍数）再 +1 */
export function firstClearItemCount(stars: number, levelIndex: number): number {
  if (stars < 2) {
    return 0;
  }
  return levelIndex % 5 === 0 ? 2 : 1;
}

/** 确定性「随机」道具，避免引入额外 RNG 依赖，同时保证同一关结果可复现 */
export function rewardItemFor(levelIndex: number, stars: number): ItemKind {
  const index = Math.abs(levelIndex * 7 + stars * 3) % ITEM_KINDS.length;
  return ITEM_KINDS[index] as ItemKind;
}

export function grantItem(items: ItemInventory, kind: ItemKind): ItemInventory {
  return { ...items, [kind]: Math.min(MAX_ITEM_COUNT, items[kind] + 1) };
}

export function clampCoins(coins: number): number {
  return clamp(Math.floor(coins), 0, MAX_COINS);
}

export function clampItemCount(count: number): number {
  return clamp(Math.floor(count), 0, MAX_ITEM_COUNT);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.floor(value)));
}
