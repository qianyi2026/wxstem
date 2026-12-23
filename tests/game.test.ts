import assert from 'node:assert/strict';
import test from 'node:test';
import { StackGame } from '../core/src/index';
import type { LevelConfig } from '../core/src/index';

function customLevel(patterns: readonly number[], rows = 3, cols = 3): LevelConfig {
  return {
    schemaVersion: 2,
    id: 'TEST',
    name: '测试关',
    rows,
    cols,
    layers: 1,
    patternCount: 4,
    blocks: patterns.map((pattern, index) => ({
      id: `B${index}`,
      layer: 0,
      row: Math.floor(index / cols),
      col: index % cols,
      pattern,
    })),
    estimatedSeconds: 60,
    seed: 1,
  };
}

function clickAll(game: StackGame, count: number): void {
  for (let i = 0; i < count; i += 1) {
    game.click(`B${i}`);
  }
}

test('只能点击当前格最上层方块', () => {
  const level = customLevel([1, 1, 1]);
  const stacked: LevelConfig = {
    ...level,
    layers: 2,
    blocks: [
      { id: 'LOW', layer: 0, row: 0, col: 0, pattern: 1 },
      { id: 'HIGH', layer: 1, row: 0, col: 0, pattern: 1 },
    ],
  };
  const game = new StackGame(stacked);
  assert.equal(game.isClickable('LOW'), false);
  assert.equal(game.click('LOW').reason, 'blocked');
  assert.equal(game.click('HIGH').accepted, true);
  assert.equal(game.isClickable('LOW'), true);
});

test('同图案满 3 个自动消除并通关', () => {
  const game = new StackGame(customLevel([1, 1, 1]));
  assert.equal(game.click('B0').accepted, true);
  assert.equal(game.click('B1').accepted, true);
  assert.equal(game.tray.length, 2);

  const result = game.click('B2');
  assert.equal(result.accepted, true);
  assert.equal(result.events.some((event) => event.type === 'match'), true);
  assert.equal(result.events.some((event) => event.type === 'win'), true);
  assert.equal(game.tray.length, 0);
  assert.equal(game.status, 'won');
  assert.equal(game.matched, 1);
});

test('判定顺序：入槽后先三消，消除成功不判失败', () => {
  const game = new StackGame(customLevel([1, 1, 2, 2, 3, 3, 1, 4]));
  clickAll(game, 7);
  assert.equal(game.status, 'playing');
  assert.equal(game.tray.length, 4);
});

test('槽位满且未触发三消时失败', () => {
  const game = new StackGame(customLevel([1, 1, 2, 2, 3, 3, 4]));
  clickAll(game, 7);
  assert.equal(game.tray.length, 7);
  assert.equal(game.status, 'lost');
  assert.equal(game.isTrayFull, true);
});

test('槽内按图案首次入槽顺序聚合，而不是按图案编号', () => {
  const game = new StackGame(customLevel([2, 1, 2, 1]));
  game.click('B0');
  game.click('B1');
  game.click('B2');
  game.click('B3');
  assert.deepEqual(
    game.tray.map((slot) => slot.pattern),
    [2, 2, 1, 1],
  );
});

test('复活算法：并列取更早入槽，移除过程不触发三消', () => {
  // 按 A,B,A,B,C,D,E 的顺序入槽，对应补充说明 Q-01 例 2
  const game = new StackGame(customLevel([1, 2, 1, 2, 3, 4, 5]));
  clickAll(game, 7);
  assert.equal(game.status, 'lost');
  // 展示顺序为「同图案相邻」，但复活按入槽序号（seq）取最早
  assert.deepEqual(
    game.tray.map((slot) => slot.blockId),
    ['B0', 'B2', 'B1', 'B3', 'B4', 'B5', 'B6'],
  );

  const revived = game.revive(3);
  assert.equal(revived.ok, true);
  assert.deepEqual(revived.cleared, ['B0', 'B1', 'B2']);
  assert.equal(game.status, 'playing');
  assert.deepEqual(
    game.tray.map((slot) => slot.blockId),
    ['B3', 'B4', 'B5', 'B6'],
  );
  // 移除不触发三消，也不计消除数
  assert.equal(game.matched, 0);
});

test('复活只清 3 格，不重判失败', () => {
  const game = new StackGame(customLevel([1, 1, 2, 2, 3, 3, 4]));
  clickAll(game, 7);
  const revived = game.revive(3);
  assert.equal(revived.cleared.length, 3);
  assert.equal(game.tray.length, 4);
  assert.equal(game.status, 'playing');
});

test('+3 槽本局永久有效、不可叠加、上限恒为 10', () => {
  const game = new StackGame(customLevel([1, 1, 2, 2, 3, 3, 4, 5, 6]));
  assert.equal(game.addSlots(3), 10);
  assert.equal(game.addSlots(3), 10);
  assert.equal(game.slotBoostApplied, true);
  clickAll(game, 7);
  assert.equal(game.status, 'playing');
});

test('撤回把最近入槽的方块放回棋盘', () => {
  const game = new StackGame(customLevel([1, 2, 3]));
  game.click('B0');
  game.click('B1');
  const undone = game.undoLastPick();
  assert.equal(undone.ok, true);
  assert.equal(undone.blockId, 'B1');
  assert.equal(game.tray.length, 1);
  assert.equal(game.isClickable('B1'), true);
  assert.equal(game.click('B1').accepted, true);
});

test('移出销毁最早入槽的方块且不判失败', () => {
  const game = new StackGame(customLevel([1, 2, 2, 3, 4, 5, 6]));
  game.click('B0');
  game.click('B1');
  game.click('B2');
  const removed = game.removeFromTray();
  assert.equal(removed.ok, true);
  assert.equal(removed.blockId, 'B0');
  assert.equal(game.tray.length, 2);
  assert.equal(game.status, 'playing');
});

test('洗牌只改图案位置，不改变图案数量分布', () => {
  const game = new StackGame(customLevel([1, 1, 1, 2, 2, 2]));
  const before = game.getPatternCounts();
  assert.equal(game.shufflePatterns(42).moved, 6);
  assert.deepEqual(game.getPatternCounts(), before);
});

test('结算后禁止继续点击，也不可撤回/移出', () => {
  const game = new StackGame(customLevel([1, 1, 1]));
  game.click('B0');
  game.click('B1');
  game.click('B2');
  assert.equal(game.click('B0').reason, 'not_playing');
  assert.equal(game.undoLastPick().ok, false);
  assert.equal(game.removeFromTray().ok, false);
});
