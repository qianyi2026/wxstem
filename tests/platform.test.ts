import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlatform, hasWechatApi, MockPlatform } from '../platform/src/index';

test('非微信环境下 createPlatform 回退到 Mock', () => {
  assert.equal(hasWechatApi(), false);
  assert.equal(createPlatform().name, 'mock');
  assert.equal(createPlatform({ forceMock: true }).name, 'mock');
});

test('Mock 登录返回递增 code', async () => {
  const platform = new MockPlatform();
  assert.deepEqual(await platform.login(), { code: 'mock-code-1' });
  assert.deepEqual(await platform.login(), { code: 'mock-code-2' });
});

test('Mock 本地存档支持读写与删除', async () => {
  const platform = new MockPlatform();
  assert.equal(await platform.storage.get('save'), null);

  await platform.storage.set('save', { level: 3, coins: 120 });
  assert.deepEqual(await platform.storage.get('save'), { level: 3, coins: 120 });

  await platform.storage.remove('save');
  assert.equal(await platform.storage.get('save'), null);
});

test('Mock 激励视频结果可配置', async () => {
  const rewarded = await new MockPlatform().showRewardedVideo('adunit-test');
  assert.deepEqual(rewarded, { watched: true });

  const skipped = await new MockPlatform({ rewardedWatched: false }).showRewardedVideo('adunit-test');
  assert.deepEqual(skipped, { watched: false });

  await assert.rejects(() => new MockPlatform().showRewardedVideo(''), /广告位 ID/);
});

test('Mock 分享会记录调用参数', async () => {
  const platform = new MockPlatform();
  const result = await platform.share({ title: '一起来玩', query: 'from=test' });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(platform.sharedOptions, [{ title: '一起来玩', query: 'from=test' }]);
});

test('Mock 震动计数可断言，且不抛错', async () => {
  const platform = new MockPlatform();
  await platform.vibrateShort();
  await platform.vibrateShort();
  assert.equal(platform.vibrateCount, 2);
});

test('Mock 系统信息包含安全区与屏幕尺寸', async () => {
  const info = await new MockPlatform().getSystemInfo();
  assert.equal(info.platform, 'devtools');
  assert.equal(info.screenWidth, 720);
  assert.notEqual(info.safeArea, null);
});
