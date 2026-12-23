import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');

function listTs(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'generated') {
        continue;
      }
      files.push(...listTs(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

test('R1 D-02/D-03：发布代码不含 mock 广告位，广告自测场景已移除', () => {
  const offenders = listTs(path.join(ROOT, 'assets/scripts')).filter((file) => {
    if (file.endsWith(path.join('app', 'AdConfig.ts'))) {
      return false;
    }
    // 只拦截真正传给平台的字面量 mock 广告位
    return /['"]mock-[a-z]/.test(readFileSync(file, 'utf8'));
  });
  assert.deepEqual(offenders, []);
  assert.equal(existsSync(path.join(ROOT, 'assets/scenes/ad-reward.scene')), false);
  assert.equal(existsSync(path.join(ROOT, 'assets/scripts/pages/AdRewardPopup.ts')), false);
});

test('R1 D-02/D-06：广告位与隐私文案走配置文件且结构完整', () => {
  const ads = JSON.parse(readFileSync(path.join(ROOT, 'configs/ads.json'), 'utf8')) as Record<string, unknown>;
  assert.equal(typeof ads.revive, 'string');
  assert.equal(typeof ads.boost, 'string');

  const privacy = JSON.parse(readFileSync(path.join(ROOT, 'configs/privacy.json'), 'utf8')) as {
    title?: string;
    updatedAt?: string;
    sections?: Array<{ heading?: string; lines?: string[] }>;
  };
  assert.equal(typeof privacy.title, 'string');
  assert.equal(typeof privacy.updatedAt, 'string');
  assert.ok((privacy.sections?.length ?? 0) > 0);
  for (const section of privacy.sections ?? []) {
    assert.equal(typeof section.heading, 'string');
    assert.ok((section.lines?.length ?? 0) > 0);
  }
});

test('R1 D-11：verify 首步自动 sync，快照可直接跑通前置步骤', () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  assert.match(pkg.scripts?.verify ?? '', /^npm run sync &&/);
  assert.equal(pkg.scripts?.prebuild, 'node tools/sync-shared.mjs');
});
