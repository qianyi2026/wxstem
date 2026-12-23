import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { LEVEL_SPECS, validateLevel, validateLevels } from '../core/src/index';
import type { LevelConfig } from '../core/src/index';

const LEVELS_DIR = path.join(import.meta.dirname, '..', 'configs', 'levels');

async function loadLevels(): Promise<Array<{ file: string; level: LevelConfig }>> {
  const files = (await readdir(LEVELS_DIR)).filter((file) => file.endsWith('.json')).sort();
  const levels: Array<{ file: string; level: LevelConfig }> = [];
  for (const file of files) {
    levels.push({ file, level: JSON.parse(await readFile(path.join(LEVELS_DIR, file), 'utf8')) as LevelConfig });
  }
  return levels;
}

test('configs/levels 提供 40 个 M2 关卡', async () => {
  const files = (await readdir(LEVELS_DIR)).filter((file) => file.endsWith('.json')).sort();
  assert.equal(files.length, 40);
  assert.equal(files[0], 'level-001.json');
  assert.equal(files[39], 'level-040.json');
});

test('40 关配置全部通过校验且不含答案', async () => {
  const files = (await readdir(LEVELS_DIR)).filter((file) => file.endsWith('.json')).sort();
  const levels: LevelConfig[] = [];
  const ids = new Set<string>();

  for (const file of files) {
    const parsed = JSON.parse(await readFile(path.join(LEVELS_DIR, file), 'utf8')) as Record<string, unknown>;
    assert.equal(parsed.schemaVersion, 2, `${file} schemaVersion 应为 2`);
    assert.equal('solution' in parsed, false, `${file} 不应包含答案`);
    const level = parsed as unknown as LevelConfig;
    assert.equal(ids.has(level.id), false, `关卡 ID 重复：${level.id}`);
    assert.equal(level.blocks.length <= 96, true);
    ids.add(level.id);
    levels.push(level);
  }

  const batch = validateLevels(levels);
  const failed = batch.results.filter((result) => !result.ok);
  assert.deepEqual(
    failed.map((result) => result.id),
    [],
    failed.map((result) => `${result.id}: ${result.issues.map((i) => i.code).join(',')}`).join('; '),
  );
});

test('40 关参数与附录 A 对账：方块数 / 图案种类 / 遮挡率 / 层数', async () => {
  const levels = await loadLevels();
  assert.equal(levels.length, LEVEL_SPECS.length);
  for (const { file, level } of levels) {
    const spec = LEVEL_SPECS[Number(level.id.slice(1)) - 1];
    assert.ok(spec, `${file} 找不到附录 A 参数`);
    const metrics = validateLevel(level).metrics;
    assert.equal(metrics.blockCount, spec.blocks, `${file} 方块数`);
    assert.equal(metrics.patternCount, spec.patterns, `${file} 图案种类`);
    assert.equal(metrics.layers, spec.layers, `${file} 层数`);
    // 遮挡率按整数百分比对账，允许 ±1pp 的取整误差
    const occlusion = Math.round(metrics.occlusionRatio * 100);
    assert.ok(Math.abs(occlusion - spec.occlusion) <= 1, `${file} 遮挡率 ${occlusion}% 与附录 ${spec.occlusion}% 偏差过大`);
  }
});

test('R-01 图案分配：按组均分，前 r 种多 1 组，每种数量为 3 的倍数', async () => {
  const levels = await loadLevels();
  for (const { file, level } of levels) {
    const groups = level.blocks.length / 3;
    const base = Math.floor(groups / level.patternCount);
    const remainder = groups - base * level.patternCount;
    const counts = new Map<number, number>();
    for (const block of level.blocks) {
      counts.set(block.pattern, (counts.get(block.pattern) ?? 0) + 1);
    }
    assert.equal(counts.size, level.patternCount, `${file} 图案种类`);
    for (let pattern = 1; pattern <= level.patternCount; pattern += 1) {
      const expected = (base + (pattern <= remainder ? 1 : 0)) * 3;
      assert.equal(counts.get(pattern), expected, `${file} 图案 ${pattern} 数量`);
      assert.equal((counts.get(pattern) ?? 0) % 3, 0, `${file} 图案 ${pattern} 不是 3 的倍数`);
    }
  }
});

test('第 1 关与爽关起手保证连消', async () => {
  const levels = await loadLevels();
  for (const { file, level } of levels) {
    const index = Number(level.id.slice(1));
    if (index !== 1 && index % 5 !== 0) {
      continue;
    }
    const topByCell = new Map<string, { layer: number; pattern: number }>();
    for (const block of level.blocks) {
      const key = `${block.row}:${block.col}`;
      const current = topByCell.get(key);
      if (!current || block.layer > current.layer) {
        topByCell.set(key, { layer: block.layer, pattern: block.pattern });
      }
    }
    const counts = new Map<number, number>();
    for (const item of topByCell.values()) {
      counts.set(item.pattern, (counts.get(item.pattern) ?? 0) + 1);
    }
    const hasTriple = [...counts.values()].some((count) => count >= 3);
    assert.equal(hasTriple, true, `${file} 起手没有可点的三连`);
  }
});
