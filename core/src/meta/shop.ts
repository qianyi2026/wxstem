/**
 * 金币商店：用通关累计的金币购买局内道具，局内可替代激励视频使用。
 *
 * 价格与道具口径见《玩法规格补充说明 v1.0》Q-07：
 * 撤回 60 / 洗牌 80 / 移出 100；扣币与发货在同一纯函数内完成，保证原子性。
 */
import type { SaveDataV1 } from './save';
import type { ItemKind } from './save';
import { MAX_ITEM_COUNT } from './economy';

export interface ShopItem {
  readonly id: string;
  readonly name: string;
  readonly desc: string;
  /** 单价（金币） */
  readonly price: number;
  /** 购买后增加的道具 */
  readonly item: ItemKind;
}

export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: 'undo_pack', name: '撤回', desc: '把最近一次入槽的方块放回原位', price: 60, item: 'undo' },
  { id: 'shuffle_pack', name: '洗牌', desc: '重排场上剩余方块的图案', price: 80, item: 'shuffle' },
  { id: 'remove_pack', name: '移出', desc: '把数量最多的图案整组移出（2 个）', price: 100, item: 'remove' },
];

export type ShopRejectReason = 'unknown_item' | 'not_enough_coins' | 'item_full';

export interface PurchaseResult {
  readonly ok: boolean;
  readonly reason?: ShopRejectReason;
  readonly save: SaveDataV1;
  readonly item?: ShopItem;
  readonly spent?: number;
}

export function findShopItem(id: string): ShopItem | null {
  return SHOP_ITEMS.find((item) => item.id === id) ?? null;
}

export function itemCount(save: SaveDataV1, item: ItemKind): number {
  return save.items[item];
}

/** 购买：金币不足或商品不存在时原样返回存档 */
export function purchaseItem(save: SaveDataV1, id: string): PurchaseResult {
  const item = findShopItem(id);
  if (!item) {
    return { ok: false, reason: 'unknown_item', save };
  }
  if (save.coins < item.price) {
    return { ok: false, reason: 'not_enough_coins', save, item };
  }
  if (save.items[item.item] >= MAX_ITEM_COUNT) {
    return { ok: false, reason: 'item_full', save, item };
  }
  return {
    ok: true,
    save: {
      ...save,
      coins: save.coins - item.price,
      items: { ...save.items, [item.item]: save.items[item.item] + 1 },
    },
    item,
    spent: item.price,
  };
}

/** 消耗一个道具：数量为 0 时返回 ok=false，存档不变 */
export function consumeItem(save: SaveDataV1, item: ItemKind): { ok: boolean; save: SaveDataV1 } {
  const count = save.items[item];
  if (count <= 0) {
    return { ok: false, save };
  }
  return {
    ok: true,
    save: { ...save, items: { ...save.items, [item]: count - 1 } },
  };
}
