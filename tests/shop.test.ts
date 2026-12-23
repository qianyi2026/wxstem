import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHOP_ITEMS,
  consumeItem,
  createDefaultSave,
  findShopItem,
  itemCount,
  parseSave,
  purchaseItem,
} from '../core/src/index';
import type { SaveDataV1 } from '../core/src/index';

const TODAY = '2026-12-23';

function saveWithCoins(coins: number): SaveDataV1 {
  return { ...createDefaultSave(TODAY), coins };
}

test('商店商品：撤回 60 / 洗牌 80 / 移出 100，id 唯一', () => {
  const ids = new Set(SHOP_ITEMS.map((item) => item.id));
  assert.equal(ids.size, SHOP_ITEMS.length);
  assert.deepEqual(
    SHOP_ITEMS.map((item) => [item.item, item.price]),
    [
      ['undo', 60],
      ['shuffle', 80],
      ['remove', 100],
    ],
  );
  assert.equal(findShopItem('undo_pack')?.name, '撤回');
  assert.equal(findShopItem('not-exist'), null);
});

test('购买成功：扣金币并增加对应库存，原存档不变', () => {
  const save = saveWithCoins(100);
  const result = purchaseItem(save, 'undo_pack');
  assert.equal(result.ok, true);
  assert.equal(result.spent, 60);
  assert.equal(result.save.coins, 40);
  assert.equal(itemCount(result.save, 'undo'), 3);
  assert.equal(save.coins, 100);
  assert.equal(itemCount(save, 'undo'), 2);
});

test('金币不足或商品不存在时拒绝购买且不改存档', () => {
  const poor = saveWithCoins(10);
  const denied = purchaseItem(poor, 'remove_pack');
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'not_enough_coins');
  assert.equal(denied.save.coins, 10);

  const unknown = purchaseItem(poor, 'gold_pack');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.reason, 'unknown_item');
  assert.equal(unknown.save, poor);
});

test('道具消耗：有库存时扣 1，无库存时返回失败', () => {
  const purchased = purchaseItem(saveWithCoins(200), 'shuffle_pack').save;
  const first = consumeItem(purchased, 'shuffle');
  assert.equal(first.ok, true);
  assert.equal(itemCount(first.save, 'shuffle'), 1);

  const second = consumeItem(first.save, 'shuffle');
  assert.equal(second.ok, true);
  const third = consumeItem(second.save, 'shuffle');
  assert.equal(third.ok, false);
  assert.equal(third.save, second.save);
});

test('存档：道具默认 2/1/1，解析保留合法库存并忽略脏数据', () => {
  const defaults = createDefaultSave(TODAY);
  assert.deepEqual(defaults.items, { undo: 2, shuffle: 1, remove: 1 });

  const parsed = parseSave({ version: 1, items: { undo: 2, shuffle: -3, remove: 'x' } }, TODAY);
  assert.deepEqual(parsed.items, { undo: 2, shuffle: 0, remove: 0 });

  const broken = parseSave({ version: 1, items: null }, TODAY);
  assert.deepEqual(broken.items, { undo: 2, shuffle: 1, remove: 1 });
});
