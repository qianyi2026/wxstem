/**
 * 金币商店：用通关累计的金币购买局内道具，局内可替代激励视频使用。
 *
 * 纯 TS，无引擎/平台依赖；扣款与库存都写进本地存档，便于单测与埋点对比。
 */
import type { ItemInventory, ItemKind, SaveDataV1 } from './save';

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
  { id: 'revive_ticket', name: '复活券', desc: '失败时免广告复活，清掉 3 格', price: 80, item: 'revive' },
  { id: 'shuffle_ticket', name: '洗牌券', desc: '局内免广告重排剩余图案', price: 50, item: 'shuffle' },
  { id: 'slots_ticket', name: '槽位券', desc: '局内免广告临时 +3 槽位', price: 60, item: 'slots' },
];

export type ShopRejectReason = 'unknown_item' | 'not_enough_coins';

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
  const inventory: ItemInventory = {
    ...save.items,
    [item.item]: save.items[item.item] + 1,
  };
  return {
    ok: true,
    save: { ...save, coins: save.coins - item.price, items: inventory },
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
