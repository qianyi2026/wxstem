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
    if (adUnitId.trim().length === 0) {
      // 未配置广告位：按「不可用」处理，由上层走金币/道具兜底
      return Promise.resolve({ status: 'unavailable' });
    }
    const ad = this.getRewardedAd(adUnitId);

    return new Promise<RewardedVideoResult>((resolve) => {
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
      const fail = (): void => {
        // 加载/播放失败统一视为无填充，不向上抛错，避免打断局内流程
        finish({ status: 'unavailable' });
      };
      function onClose(result?: WxRewardedVideoCloseResult): void {
        // 只认明确的 isEnded === true；字段缺失（老基础库）按未看完处理，防止误发奖
        finish({ status: result?.isEnded === true ? 'watched' : 'closed' });
      }
      function onError(): void {
        fail();
      }

      ad.onClose(onClose);
      ad.onError(onError);
      ad.load()
        .then(() => ad.show())
        .catch(() => fail());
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

  hideShareMenu(): void {
    if (typeof this.api.hideShareMenu === 'function') {
      this.api.hideShareMenu({});
    }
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
