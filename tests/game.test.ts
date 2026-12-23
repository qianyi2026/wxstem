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

test('槽位满且无法消除时失败', () => {
  const game = new StackGame(customLevel([1, 1, 2, 2, 3, 3, 4, 5, 6]));
  for (let i = 0; i < 7; i += 1) {
    game.click(`B${i}`);
  }
  assert.equal(game.tray.length, 7);
  assert.equal(game.status, 'lost');
  assert.equal(game.isTrayFull, true);
});

test('失败复活清 3 格并回到进行中', () => {
  const game = new StackGame(customLevel([1, 1, 2, 2, 3, 3, 4]));
  for (let i = 0; i < 7; i += 1) {
    game.click(`B${i}`);
  }
  assert.equal(game.status, 'lost');

  const revived = game.revive(3);
  assert.equal(revived.ok, true);
  assert.equal(revived.cleared.length, 3);
  assert.equal(game.status, 'playing');
  assert.equal(game.tray.length, 4);
});

test('临时 +3 槽位可以避免 7 格爆槽', () => {
  const game = new StackGame(customLevel([1, 1, 2, 2, 3, 3, 4, 5, 6]));
  game.addSlots(3);
  for (let i = 0; i < 7; i += 1) {
    game.click(`B${i}`);
  }
  assert.equal(game.capacity, 10);
  assert.equal(game.status, 'playing');
});

test('洗牌只改图案位置，不改变图案数量分布', () => {
  const game = new StackGame(customLevel([1, 1, 1, 2, 2, 2]));
  const before = game.getPatternCounts();
  assert.equal(game.shufflePatterns(42).moved, 6);
  assert.deepEqual(game.getPatternCounts(), before);
});

test('结算后禁止继续点击', () => {
  const game = new StackGame(customLevel([1, 1, 1]));
  game.click('B0');
  game.click('B1');
  game.click('B2');
  assert.equal(game.click('B0').reason, 'not_playing');
});
