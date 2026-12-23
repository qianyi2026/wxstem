import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { validateLevels } from '../core/src/index';
import type { LevelConfig } from '../core/src/index';

const LEVELS_DIR = path.join(import.meta.dirname, '..', 'configs', 'levels');

test('configs/levels 提供 40 个占位关卡', async () => {
  const files = (await readdir(LEVELS_DIR)).filter((file) => file.endsWith('.json')).sort();
  assert.equal(files.length, 40);
  assert.equal(files[0], 'level-001.json');
  assert.equal(files[39], 'level-040.json');
});

test('占位关卡全部通过校验且不携带答案', async () => {
  const files = (await readdir(LEVELS_DIR)).filter((file) => file.endsWith('.json')).sort();
  const levels: LevelConfig[] = [];
  const ids = new Set<string>();

  for (const file of files) {
    const raw = await readFile(path.join(LEVELS_DIR, file), 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    assert.equal('solution' in parsed, false, `${file} 不应包含参考解`);
    const level = parsed as unknown as LevelConfig;
    assert.equal(ids.has(level.id), false, `关卡 ID 重复：${level.id}`);
    ids.add(level.id);
    levels.push(level);
  }

  const batch = validateLevels(levels);
  const failed = batch.results.filter((result) => !result.ok);
  assert.deepEqual(
    failed.map((result) => result.id),
    [],
    failed.map((result) => `${result.id}: ${result.issues.map((issue) => issue.code).join(',')}`).join('; '),
  );
});
