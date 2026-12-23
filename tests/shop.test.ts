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

test('商店商品：id 唯一、单价为正、对应道具合法', () => {
  const ids = new Set(SHOP_ITEMS.map((item) => item.id));
  assert.equal(ids.size, SHOP_ITEMS.length);
  for (const item of SHOP_ITEMS) {
    assert.ok(item.price > 0, `${item.id} 单价应为正`);
    assert.ok(['revive', 'shuffle', 'slots'].includes(item.item));
    assert.equal(findShopItem(item.id)?.name, item.name);
  }
  assert.equal(findShopItem('not-exist'), null);
});

test('购买成功：扣金币并增加对应库存', () => {
  const save = saveWithCoins(100);
  const result = purchaseItem(save, 'revive_ticket');
  assert.equal(result.ok, true);
  assert.equal(result.spent, 80);
  assert.equal(result.save.coins, 20);
  assert.equal(itemCount(result.save, 'revive'), 1);
  // 原存档不变（纯函数）
  assert.equal(save.coins, 100);
  assert.equal(itemCount(save, 'revive'), 0);
});

test('金币不足或商品不存在时拒绝购买且不改存档', () => {
  const poor = saveWithCoins(10);
  const denied = purchaseItem(poor, 'revive_ticket');
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'not_enough_coins');
  assert.equal(denied.save.coins, 10);
  assert.equal(itemCount(denied.save, 'revive'), 0);

  const unknown = purchaseItem(poor, 'gold_pack');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.reason, 'unknown_item');
  assert.equal(unknown.save, poor);
});

test('道具消耗：有库存时扣 1，无库存时返回失败', () => {
  const purchased = purchaseItem(saveWithCoins(200), 'shuffle_ticket').save;
  const first = consumeItem(purchased, 'shuffle');
  assert.equal(first.ok, true);
  assert.equal(itemCount(first.save, 'shuffle'), 0);

  const second = consumeItem(first.save, 'shuffle');
  assert.equal(second.ok, false);
  assert.equal(second.save, first.save);
});

test('存档：默认库存为 0，解析保留合法库存并忽略脏数据', () => {
  const defaults = createDefaultSave(TODAY);
  assert.deepEqual(defaults.items, { revive: 0, shuffle: 0, slots: 0 });

  const parsed = parseSave(
    {
      version: 1,
      coins: 30,
      items: { revive: 2, shuffle: -3, slots: 'x' },
    },
    TODAY,
  );
  assert.deepEqual(parsed.items, { revive: 2, shuffle: 0, slots: 0 });

  const broken = parseSave({ version: 1, items: null }, TODAY);
  assert.deepEqual(broken.items, { revive: 0, shuffle: 0, slots: 0 });
});
