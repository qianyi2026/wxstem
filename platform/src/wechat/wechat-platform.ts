/**
 * 微信小游戏平台实现：登录、激励视频、本地存档、分享、系统信息。
 * 只在检测到全局 wx 时由 createPlatform() 实例化。
 */
import { toError } from '../errors';
import type {
  LoginResult,
  PlatformAdapter,
  RewardedVideoResult,
  ShareOptions,
  ShareResult,
  StorageLike,
  SystemInfo,
} from '../types';
import type { WxApi, WxRewardedVideoAd, WxRewardedVideoCloseResult, WxSystemInfo } from './wx-types';

export class WechatPlatform implements PlatformAdapter {
  readonly name = 'wechat' as const;
  readonly storage: StorageLike;

  private readonly api: WxApi;
  private readonly rewardedAds = new Map<string, WxRewardedVideoAd>();

  constructor(api: WxApi) {
    this.api = api;
    this.storage = {
      get: async <T>(key: string): Promise<T | null> => {
        const value = this.api.getStorageSync(key);
        if (value === '' || value === undefined || value === null) {
          return null;
        }
        return value as T;
      },
      set: async <T>(key: string, value: T): Promise<void> => {
        this.api.setStorageSync(key, value);
      },
      remove: async (key: string): Promise<void> => {
        this.api.removeStorageSync(key);
      },
    };
  }

  async getSystemInfo(): Promise<SystemInfo> {
    const raw = this.api.getSystemInfoSync();
    return mapSystemInfo(raw);
  }

  login(): Promise<LoginResult> {
    return new Promise<LoginResult>((resolve, reject) => {
      this.api.login({
        success: (res) => resolve({ code: res.code }),
        fail: (err) => reject(toError(err, '微信登录失败')),
      });
    });
  }

  showRewardedVideo(adUnitId: string): Promise<RewardedVideoResult> {
    if (adUnitId.length === 0) {
      return Promise.reject(new Error('showRewardedVideo 需要有效的广告位 ID'));
    }
    const ad = this.getRewardedAd(adUnitId);

    return new Promise<RewardedVideoResult>((resolve, reject) => {
      let settled = false;

      const cleanup = (): void => {
        ad.offClose(onClose);
        ad.offError(onError);
      };
      const finish = (result: RewardedVideoResult): void => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve(result);
      };
      const fail = (err: unknown): void => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        reject(toError(err, '激励视频播放失败'));
      };
      function onClose(result?: WxRewardedVideoCloseResult): void {
        // 老版本基础库没有 isEnded 字段，按看完处理
        finish({ watched: result?.isEnded !== false });
      }
      function onError(err: unknown): void {
        fail(err);
      }

      ad.onClose(onClose);
      ad.onError(onError);
      ad.load()
        .then(() => ad.show())
        .catch(fail);
    });
  }

  async share(options: ShareOptions): Promise<ShareResult> {
    this.api.shareAppMessage({
      title: options.title,
      imageUrl: options.imageUrl,
      query: options.query,
    });
    return { ok: true };
  }

  /** 短震动：低版本基础库没有该 API 或用户拒绝时静默忽略 */
  vibrateShort(): Promise<void> {
    if (typeof this.api.vibrateShort !== 'function') {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.api.vibrateShort?.({
        type: 'light',
        success: () => resolve(),
        fail: () => resolve(),
      });
    });
  }

  private getRewardedAd(adUnitId: string): WxRewardedVideoAd {
    const cached = this.rewardedAds.get(adUnitId);
    if (cached) {
      return cached;
    }
    const ad = this.api.createRewardedVideoAd({ adUnitId });
    this.rewardedAds.set(adUnitId, ad);
    return ad;
  }
}

function mapSystemInfo(raw: WxSystemInfo): SystemInfo {
  const platform: SystemInfo['platform'] =
    raw.platform === 'ios' || raw.platform === 'android' || raw.platform === 'devtools'
      ? raw.platform
      : 'unknown';
  return {
    platform,
    screenWidth: raw.screenWidth ?? 0,
    screenHeight: raw.screenHeight ?? 0,
    pixelRatio: raw.pixelRatio ?? 1,
    safeArea: raw.safeArea
      ? {
          left: raw.safeArea.left,
          top: raw.safeArea.top,
          width: raw.safeArea.width,
          height: raw.safeArea.height,
        }
      : null,
    appVersion: raw.version ?? '',
    sdkVersion: raw.SDKVersion ?? '',
  };
}
