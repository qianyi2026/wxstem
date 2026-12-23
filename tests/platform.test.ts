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

test('Mock 激励视频三态：watched / closed / unavailable', async () => {
  assert.deepEqual(await new MockPlatform().showRewardedVideo('adunit-test'), { status: 'watched' });
  assert.deepEqual(
    await new MockPlatform({ rewardedStatus: 'closed' }).showRewardedVideo('adunit-test'),
    { status: 'closed' },
  );
  assert.deepEqual(
    await new MockPlatform({ rewardedStatus: 'unavailable' }).showRewardedVideo('adunit-test'),
    { status: 'unavailable' },
  );
  // 未配置广告位不抛错，按不可用处理
  assert.deepEqual(await new MockPlatform().showRewardedVideo(''), { status: 'unavailable' });
});

test('Mock 可隐藏转发菜单', () => {
  const platform = new MockPlatform();
  platform.hideShareMenu();
  assert.equal(platform.hideShareMenuCount, 1);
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
