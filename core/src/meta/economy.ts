/**
 * 经济与星级口径（纯 TS）。
 *
 * 金币数值以《玩法规格补充说明 v1.0》Q-07 / Q-08 为准：
 * - 初始金币 100、初始道具 撤回 2 / 洗牌 1 / 移出 1；
 * - 首通 1★/2★/3★ = 20/30/40，重玩通关固定 10；
 * - 首通 2★ 及以上额外 1 个随机道具，爽关（每 5 关）再 +1；
 * - 金币上限 999999，道具每种上限 99。
 *
 * 注：星级判定规则未在补充说明中定义（原案 v0.9 §5 未随本文件下发），
 * 这里采用「步数不超过方块数 3★、超出 15% 内 2★、否则 1★」的临时规则，
 * 待策划回填后只需要改 starsForClear。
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

/** 星级：3★ 步数 ≤ 方块数；2★ 步数 ≤ 方块数 × 1.15；否则 1★ */
export function starsForClear(blockCount: number, moves: number): number {
  if (blockCount <= 0) {
    return 1;
  }
  if (moves <= blockCount) {
    return 3;
  }
  if (moves <= Math.ceil(blockCount * 1.15)) {
    return 2;
  }
  return 1;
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
