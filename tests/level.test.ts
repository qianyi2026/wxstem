import assert from 'node:assert/strict';
import test from 'node:test';
import { generateLevel, placeholderOptionsFor, validateLevel } from '../core/src/index';

test('40 关生成结果全部通过结构校验', () => {
  const results = [];
  for (let index = 1; index <= 40; index += 1) {
    const level = generateLevel(placeholderOptionsFor(index));
    const result = validateLevel(level);
    assert.equal(result.ok, true, `${level.id} 校验失败：${result.issues.map((i) => i.code).join(',')}`);
    assert.equal(level.blocks.length <= 96, true);
    assert.equal(level.estimatedSeconds >= 60 && level.estimatedSeconds <= 120, true);
    assert.equal(level.patternCount >= 4 && level.patternCount <= 9, true);
    results.push(result);
  }
  assert.equal(results.length, 40);
});

test('每种图案数量都是 3 的倍数', () => {
  for (let index = 1; index <= 40; index += 1) {
    const level = generateLevel(placeholderOptionsFor(index));
    const counts = new Map<number, number>();
    for (const block of level.blocks) {
      counts.set(block.pattern, (counts.get(block.pattern) ?? 0) + 1);
    }
    for (const [pattern, count] of counts) {
      assert.equal(count % 3, 0, `${level.id} 图案 ${pattern} 数量 ${count}`);
    }
  }
});

test('图案种类 K 从 4 递增到 9', () => {
  assert.equal(generateLevel(placeholderOptionsFor(1)).patternCount, 4);
  assert.equal(generateLevel(placeholderOptionsFor(40)).patternCount, 9);
});

test('遮挡比例随关卡提升', () => {
  const first = validateLevel(generateLevel(placeholderOptionsFor(1))).metrics;
  const last = validateLevel(generateLevel(placeholderOptionsFor(40))).metrics;
  assert.equal(last.occlusionRatio > first.occlusionRatio, true);
  assert.equal(last.maxStack >= 3, true);
});

test('同一 seed 生成结果一致', () => {
  const options = placeholderOptionsFor(12);
  assert.deepEqual(generateLevel(options), generateLevel(options));
});

test('高层方块只落在低层方块正上方', () => {
  const level = generateLevel(placeholderOptionsFor(30));
  const lower = new Set(level.blocks.filter((b) => b.layer === 0).map((b) => `${b.row}:${b.col}`));
  for (const block of level.blocks) {
    if (block.layer > 0) {
      assert.equal(lower.has(`${block.row}:${block.col}`), true, `${block.id} 悬空`);
    }
  }
});
