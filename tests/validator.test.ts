import assert from 'node:assert/strict';
import test from 'node:test';
import { generateLevel, placeholderOptionsFor, validateLevel } from '../core/src/index';
import type { LevelConfig } from '../core/src/index';

function level(overrides: Partial<LevelConfig> = {}): LevelConfig {
  const base = generateLevel(placeholderOptionsFor(1));
  return { ...base, ...overrides };
}

test('合法关卡通过校验', () => {
  const result = validateLevel(level());
  assert.equal(result.ok, true);
  assert.equal(result.metrics.blockCount > 0, true);
  assert.equal(result.metrics.occlusionRatio >= 0, true);
});

test('空关卡失败', () => {
  const result = validateLevel(level({ blocks: [] }));
  assert.equal(result.ok, false);
  assert.equal(result.issues.some((i) => i.code === 'NO_BLOCKS'), true);
});

test('同格重复方块失败', () => {
  const base = level();
  const first = base.blocks[0]!;
  const duplicate = { ...base.blocks[1]!, layer: first.layer, row: first.row, col: first.col };
  const result = validateLevel(level({ blocks: [first, duplicate] }));
  assert.equal(result.issues.some((i) => i.code === 'DUPLICATE_CELL'), true);
});

test('图案数量不是 3 的倍数失败', () => {
  const base = level();
  const blocks = base.blocks.slice(0, -1);
  const result = validateLevel(level({ blocks }));
  assert.equal(result.issues.some((i) => i.code === 'COUNT_NOT_MULTIPLE_OF_THREE'), true);
});

test('图案种类与 K 不一致失败', () => {
  const result = validateLevel(level({ patternCount: 9 }));
  assert.equal(result.issues.some((i) => i.code === 'PATTERN_COUNT_MISMATCH'), true);
});

test('坐标越界与图案越界失败', () => {
  const base = level();
  const bad = { ...base.blocks[0]!, layer: 99, row: 99, col: -1 };
  const result = validateLevel(level({ blocks: [bad] }));
  assert.equal(result.issues.some((i) => i.code === 'INVALID_BLOCK'), true);

  const badPattern = { ...base.blocks[0]!, pattern: 99 };
  const result2 = validateLevel(level({ blocks: [badPattern] }));
  assert.equal(result2.issues.some((i) => i.code === 'INVALID_PATTERN'), true);
});

test('方块数超过 96 失败', () => {
  const base = generateLevel({ seed: 1, rows: 8, cols: 8, layers: 3, patternCount: 4, blockCount: 96 });
  const doubled = [...base.blocks, ...base.blocks.slice(0, 3)];
  const result = validateLevel({ ...base, blocks: doubled });
  assert.equal(result.issues.some((i) => i.code === 'TOO_MANY_BLOCKS'), true);
});

test('目标时长超出 60~120 秒失败', () => {
  const result = validateLevel(level({ estimatedSeconds: 30 }));
  assert.equal(result.issues.some((i) => i.code === 'INVALID_DURATION'), true);
});
