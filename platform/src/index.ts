/**
 * 平台适配层统一出口。
 *
 * 业务代码只依赖 PlatformAdapter；环境差异（微信 / Mock）由 createPlatform 决定。
 * 该目录不 import 'cc'，可在 Node 中单测。
 */
import { MockPlatform } from './mock/mock-platform';
import { WechatPlatform } from './wechat/wechat-platform';
import type { PlatformAdapter } from './types';

export type {
  LoginResult,
  PlatformAdapter,
  PlatformName,
  RewardedStatus,
  RewardedVideoResult,
  SafeArea,
  ShareOptions,
  ShareResult,
  StorageLike,
  SystemInfo,
} from './types';
export { PlatformUnavailableError } from './errors';
export { MockPlatform } from './mock/mock-platform';
export type { MockPlatformOptions } from './mock/mock-platform';
export { WechatPlatform } from './wechat/wechat-platform';

export interface CreatePlatformOptions {
  /** 强制使用 Mock，即使当前在微信环境（便于本地调试） */
  readonly forceMock?: boolean;
}

/** 当前是否运行在微信小游戏环境 */
export function hasWechatApi(): boolean {
  return typeof wx !== 'undefined' && wx !== undefined;
}

/** 按运行环境创建平台适配器；非微信环境自动回退到 Mock */
export function createPlatform(options: CreatePlatformOptions = {}): PlatformAdapter {
  if (!options.forceMock && hasWechatApi()) {
    const api = wx;
    if (api) {
      return new WechatPlatform(api);
    }
  }
  return new MockPlatform();
}
