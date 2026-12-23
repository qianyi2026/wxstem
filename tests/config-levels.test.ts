import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { validateLevels } from '../core/src/index';
import type { LevelConfig } from '../core/src/index';

const LEVELS_DIR = path.join(import.meta.dirname, '..', 'configs', 'levels');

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
