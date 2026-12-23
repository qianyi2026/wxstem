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
    meta?: { updatedDate?: string };
    sections?: Array<{ title?: string; blocks?: Array<{ type?: string }> }>;
  };
  assert.equal(typeof privacy.title, 'string');
  assert.equal(typeof privacy.meta?.updatedDate, 'string');
  assert.equal(privacy.sections?.length, 13);
  for (const section of privacy.sections ?? []) {
    assert.equal(typeof section.title, 'string');
    assert.ok((section.blocks?.length ?? 0) > 0);
    for (const block of section.blocks ?? []) {
      assert.ok(['paragraph', 'list', 'note', 'table'].includes(block.type ?? ''));
    }
  }
});

test('R1 D-11：verify 首步自动 sync，快照可直接跑通前置步骤', () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  assert.match(pkg.scripts?.verify ?? '', /^npm run sync &&/);
  assert.equal(pkg.scripts?.prebuild, 'node tools/sync-shared.mjs');
});

test('R2 D-16：广告/确认/隐私遮罩都调用 blockInput 拦截穿透', () => {
  const files = [
    'assets/scripts/ui/AdMask.ts',
    'assets/scripts/ui/ConfirmDialog.ts',
    'assets/scripts/pages/SettingsPage.ts',
  ];
  for (const file of files) {
    const source = readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(source.includes('blockInput('), `${file} 缺少 blockInput`);
  }
  const kit = readFileSync(path.join(ROOT, 'assets/scripts/ui/UiKit.ts'), 'utf8');
  assert.ok(kit.includes('BlockInputEvents'), 'UiKit 应使用 BlockInputEvents');
});

test('R3/R4：存档写入走 SavePersister，关键节点失败有非阻断提示', () => {
  const ctx = readFileSync(path.join(ROOT, 'assets/scripts/app/GameContext.ts'), 'utf8');
  assert.ok(ctx.includes('new SavePersister('), 'GameContext 应通过 SavePersister 写入存档');
  assert.equal(/await this\.platform\.storage\.set\(/.test(ctx), false, '不应绕过 SavePersister 直接写盘');
  assert.ok(ctx.includes('pendingSave'), '应暴露未落盘状态供页面补写');
  assert.ok(ctx.includes('takeSaveNotice'), '关键节点写入失败应提供一次性提示');
  assert.equal(ctx.includes('lastPersistOk'), false, 'lastPersistOk 无消费方，应删除');
  assert.ok(ctx.includes('saveOk'), '结算数据应带本次落盘结果');

  const pages = [
    'assets/scripts/pages/ShopPage.ts',
    'assets/scripts/pages/ResultPage.ts',
    'assets/scripts/pages/GamePage.ts',
  ];
  for (const file of pages) {
    const source = readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(source.includes('存档保存失败'), `${file} 缺少写入失败的非阻断提示`);
  }
  // 金币降级扣费必须消费落盘结果，不能只看余额（R4 OBS-01）
  const game = readFileSync(path.join(ROOT, 'assets/scripts/pages/GamePage.ts'), 'utf8');
  assert.ok(game.includes('spend.saved'), '局内金币降级应消费落盘结果');
  assert.ok(game.includes('takeSaveNotice()'), '局内应消费关键节点写入失败提示');
});
