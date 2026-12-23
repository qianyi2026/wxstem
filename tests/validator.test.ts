import assert from 'node:assert/strict';
import test from 'node:test';
import { generateLevel, placeholderOptionsFor, validateLevel } from '../core/src/index';
import type { LevelConfig } from '../core/src/index';

function baseLevel(overrides: Partial<LevelConfig> = {}): LevelConfig {
  const generated = generateLevel(placeholderOptionsFor(1));
  const { solution: _solution, ...config } = generated;
  return { ...config, ...overrides };
}

test('合法关卡通过校验', () => {
  const result = validateLevel(baseLevel());
  assert.equal(result.ok, true);
  assert.equal(result.issues.length, 0);
  assert.equal(result.metrics.shortestMoves > 0, true);
});

test('起点落在墙体上会失败', () => {
  const level = baseLevel({ rows: 5, cols: 5, start: 0, goal: 24, walls: [0], moveLimit: 20 });
  const result = validateLevel(level);
  assert.equal(result.ok, false);
  assert.equal(result.issues.some((issue) => issue.code === 'START_ON_WALL'), true);
});

test('终点不可达会失败', () => {
  const level = baseLevel({ rows: 3, cols: 3, start: 0, goal: 8, walls: [3, 4, 5], moveLimit: 10 });
  const result = validateLevel(level);
  assert.equal(result.ok, false);
  assert.equal(result.issues.some((issue) => issue.code === 'UNREACHABLE_GOAL'), true);
});

test('步数上限低于最短路径会失败', () => {
  const level = baseLevel({ rows: 3, cols: 3, start: 0, goal: 8, walls: [], moveLimit: 2 });
  const result = validateLevel(level);
  assert.equal(result.ok, false);
  assert.equal(result.issues.some((issue) => issue.code === 'MOVE_LIMIT_TOO_LOW'), true);
});

test('重复墙体索引会失败', () => {
  const level = baseLevel({ rows: 4, cols: 4, start: 0, goal: 15, walls: [5, 5], moveLimit: 20 });
  const result = validateLevel(level);
  assert.equal(result.ok, false);
  assert.equal(result.issues.some((issue) => issue.code === 'DUPLICATE_WALL'), true);
});

test('尺寸与步数上限非法会失败', () => {
  const tooSmall = validateLevel(baseLevel({ rows: 2, cols: 2, start: 0, goal: 3, walls: [] }));
  assert.equal(tooSmall.issues.some((issue) => issue.code === 'INVALID_SIZE'), true);

  const badLimit = validateLevel(baseLevel({ moveLimit: 0 }));
  assert.equal(badLimit.issues.some((issue) => issue.code === 'INVALID_MOVE_LIMIT'), true);
});

test('越界墙体索引会失败', () => {
  const level = baseLevel({ rows: 3, cols: 3, start: 0, goal: 8, walls: [99], moveLimit: 10 });
  const result = validateLevel(level);
  assert.equal(result.ok, false);
  assert.equal(result.issues.some((issue) => issue.code === 'INVALID_WALL'), true);
});
