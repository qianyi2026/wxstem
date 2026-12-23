import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateLevel,
  placeholderOptionsFor,
  replayPath,
  solveLevel,
  validateLevel,
} from '../core/src/index';

test('生成器 1~40 关都能通过自身校验', () => {
  for (let index = 1; index <= 40; index += 1) {
    const level = generateLevel(placeholderOptionsFor(index));
    const result = validateLevel(level);
    assert.equal(result.ok, true, `${level.id} 校验失败：${result.issues.map((issue) => issue.code).join(',')}`);
    assert.equal(result.metrics.shortestMoves <= level.moveLimit, true);
  }
});

test('生成器参考解可被 replayPath 正向重放', () => {
  for (let index = 1; index <= 40; index += 1) {
    const level = generateLevel(placeholderOptionsFor(index));
    const replay = replayPath(level, level.solution);
    assert.equal(replay.valid, true, `${level.id} 参考解非法：${replay.errors.join('；')}`);
    assert.equal(replay.moves <= level.moveLimit, true);
  }
});

test('独立求解器只依赖关卡数据也能找到解', () => {
  const level = generateLevel(placeholderOptionsFor(20));
  const solved = solveLevel(level);
  assert.equal(solved.solved, true);
  assert.equal(solved.path[0], level.start);
  assert.equal(solved.path[solved.path.length - 1], level.goal);
});

test('同一 seed 生成结果完全一致', () => {
  const options = placeholderOptionsFor(7);
  const a = generateLevel(options);
  const b = generateLevel(options);
  assert.deepEqual(a, b);
});

test('墙体不会覆盖参考解路径', () => {
  for (let index = 1; index <= 40; index += 1) {
    const level = generateLevel(placeholderOptionsFor(index));
    const walls = new Set(level.walls);
    for (const cell of level.solution) {
      assert.equal(walls.has(cell), false, `${level.id} 的参考解经过了墙体 ${cell}`);
    }
  }
});
