import assert from 'node:assert/strict';
import test from 'node:test';
import { WechatPlatform } from '../platform/src/wechat/wechat-platform';
import type { WxRewardedVideoAd, WxRewardedVideoCloseResult } from '../platform/src/wechat/wx-types';

interface FakeAdOptions {
  readonly close?: WxRewardedVideoCloseResult;
  readonly failLoad?: boolean;
  readonly failShow?: boolean;
}

function makeFakeAd(options: FakeAdOptions): WxRewardedVideoAd {
  let onClose: ((result?: WxRewardedVideoCloseResult) => void) | null = null;
  let onError: ((err: unknown) => void) | null = null;
  const ad = {
    onClose(callback: (result?: WxRewardedVideoCloseResult) => void): void {
      onClose = callback;
    },
    offClose(): void {
      onClose = null;
    },
    onError(callback: (err: unknown) => void): void {
      onError = callback;
    },
    offError(): void {
      onError = null;
    },
    load(): Promise<void> {
      return options.failLoad ? Promise.reject(new Error('no fill')) : Promise.resolve();
    },
    show(): Promise<void> {
      if (options.failShow) {
        return Promise.reject(new Error('show failed'));
      }
      queueMicrotask(() => onClose?.(options.close));
      return Promise.resolve();
    },
  };
  return ad as unknown as WxRewardedVideoAd;
}

function makePlatform(options: FakeAdOptions): { platform: WechatPlatform; calls: { hide: number } } {
  const calls = { hide: 0 };
  const api = {
    createRewardedVideoAd: () => makeFakeAd(options),
    hideShareMenu: () => {
      calls.hide += 1;
    },
  };
  return { platform: new WechatPlatform(api as never), calls };
}

test('微信激励视频：isEnded=true 返回 watched', async () => {
  const { platform } = makePlatform({ close: { isEnded: true } });
  assert.deepEqual(await platform.showRewardedVideo('adunit-1'), { status: 'watched' });
});

test('微信激励视频：中途关闭或字段缺失都返回 closed（不误发奖）', async () => {
  const closed = makePlatform({ close: { isEnded: false } });
  assert.deepEqual(await closed.platform.showRewardedVideo('adunit-1'), { status: 'closed' });

  const missing = makePlatform({ close: {} });
  assert.deepEqual(await missing.platform.showRewardedVideo('adunit-1'), { status: 'closed' });
});

test('微信激励视频：加载/播放失败与空广告位返回 unavailable', async () => {
  const loadFail = makePlatform({ failLoad: true });
  assert.deepEqual(await loadFail.platform.showRewardedVideo('adunit-1'), { status: 'unavailable' });

  const showFail = makePlatform({ failShow: true });
  assert.deepEqual(await showFail.platform.showRewardedVideo('adunit-1'), { status: 'unavailable' });

  const empty = makePlatform({});
  assert.deepEqual(await empty.platform.showRewardedVideo(''), { status: 'unavailable' });
});

test('微信平台 hideShareMenu 会调用 wx.hideShareMenu', () => {
  const { platform, calls } = makePlatform({});
  platform.hideShareMenu();
  assert.equal(calls.hide, 1);
});
