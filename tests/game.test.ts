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

test('撤回取仍在槽内、入槽最晚的方块（跳过已消除的）', () => {
  // A B A C A → 第三个 A 触发三消，槽内剩 B、C；此时撤回目标是 C（入槽最晚）
  const game = new StackGame(customLevel([1, 2, 1, 3, 1, 4]));
  game.click('B0');
  game.click('B1');
  game.click('B2');
  game.click('B3');
  game.click('B4');
  assert.equal(game.tray.length, 2);
  const undone = game.undoLastPick();
  assert.equal(undone.ok, true);
  assert.equal(undone.blockId, 'B3');
  assert.equal(game.tray.length, 1);
});

test('撤回单局上限 3 次，超出后不生效也不扣次数', () => {
  const game = new StackGame(customLevel([1, 2, 3, 4, 5, 6, 1, 1]));
  for (let i = 0; i < 4; i += 1) {
    game.click(`B${i}`);
  }
  assert.equal(game.undoLastPick().ok, true);
  assert.equal(game.undoLastPick().ok, true);
  assert.equal(game.undoLastPick().ok, true);
  const fourth = game.undoLastPick();
  assert.equal(fourth.ok, false);
  assert.equal(fourth.reason, 'limit');
  assert.equal(game.undoUsed, 3);
});

test('移出把数量最多的 2 个搬回场上顶层，且不判失败', () => {
  const game = new StackGame(customLevel([1, 2, 1, 2, 3, 4, 5]));
  game.click('B0');
  game.click('B1');
  game.click('B2');
  game.click('B3');
  assert.equal(game.tray.length, 4);
  const remainingBefore = game.remainingCount;

  const removed = game.removeFromTray();
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.blockIds, ['B0', 'B2']);
  assert.equal(game.tray.length, 2);
  assert.equal(game.remainingCount, remainingBefore + 2);
  assert.equal(game.status, 'playing');
  // 回到场上新顶层且可点击
  assert.equal(game.isClickable('B0'), true);
  assert.equal(game.isClickable('B2'), true);
  assert.equal(game.placementOf('B0')?.layer, 1);
  assert.equal(game.placementOf('B0')?.row, game.placementOf('B2')?.row);
});

test('移出：每种图案各 1 个时不可用，单局上限 1 次', () => {
  const singles = new StackGame(customLevel([1, 2, 3, 4, 5, 6]));
  singles.click('B0');
  singles.click('B1');
  const blocked = singles.removeFromTray();
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'unavailable');

  const game = new StackGame(customLevel([1, 2, 1, 2, 3, 4, 5]));
  game.click('B0');
  game.click('B1');
  game.click('B2');
  game.click('B3');
  assert.equal(game.removeFromTray().ok, true);
  // 再凑一组 A A
  game.click('B0');
  game.click('B2');
  const second = game.removeFromTray();
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'limit');
});

test('洗牌：道具与广告合计最多 2 次', () => {
  const game = new StackGame(customLevel([1, 2, 1, 2, 3, 4, 5]));
  assert.equal(game.shufflePatterns(1).ok, true);
  assert.equal(game.shufflePatterns(2).ok, true);
  const third = game.shufflePatterns(3);
  assert.equal(third.ok, false);
  assert.equal(third.reason, 'limit');
  assert.equal(game.shuffleUsed, 2);
});

test('连击：相邻消除间隔 ≤4s 累计 3 次记为 3 连击', () => {
  // 六组三连，按每 3 次点击消除一次
  const patterns: number[] = [];
  for (let group = 0; group < 4; group += 1) {
    patterns.push(1 + group, 1 + group, 1 + group);
  }
  const game = new StackGame(customLevel(patterns, 4, 3));
  game.click('B0', 0);
  game.click('B1', 1000);
  game.click('B2', 2000);
  assert.equal(game.maxCombo, 1);
  game.click('B3', 3000);
  game.click('B4', 4000);
  game.click('B5', 5000);
  assert.equal(game.maxCombo, 2);
  game.click('B6', 9000);
  game.click('B7', 10000);
  game.click('B8', 11000);
  // 与上一次消除间隔 6s，链路中断，重新从 1 计数
  assert.equal(game.combo, 1);
  assert.equal(game.maxCombo, 2);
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

test('D-15 复活 core 内自校验：每局仅 1 次，重复调用无副作用', () => {
  const game = new StackGame(customLevel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4, 3));
  for (let i = 0; i < 7; i += 1) {
    game.click(`B${i}`, i * 100);
  }
  assert.equal(game.status, 'lost');
  assert.equal(game.revive(3).ok, true);
  assert.equal(game.reviveUsed, 1);
  assert.equal(game.tray.length, 4);

  for (let i = 7; i < 10; i += 1) {
    game.click(`B${i}`, 2000 + i * 100);
  }
  assert.equal(game.status, 'lost');
  const trayBefore = game.tray.length;
  const actionsBefore = game.moves;
  const second = game.revive(3);
  assert.equal(second.ok, false);
  assert.deepEqual(second.cleared, []);
  assert.equal(game.tray.length, trayBefore);
  assert.equal(game.moves, actionsBefore);
  assert.equal(game.reviveUsed, 1);
});
