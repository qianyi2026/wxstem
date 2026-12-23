/**
 * 微信小游戏 API 的最小类型声明。
 * 只声明当前适配层真正用到的能力，避免引入完整 wx typings 拖慢编译。
 * 本文件不产生任何运行时代码。
 */

export interface WxSafeArea {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface WxSystemInfo {
  readonly platform?: string;
  readonly screenWidth?: number;
  readonly screenHeight?: number;
  readonly pixelRatio?: number;
  readonly safeArea?: WxSafeArea;
  readonly version?: string;
  readonly SDKVersion?: string;
}

export interface WxLoginSuccess {
  readonly code: string;
}

export interface WxRewardedVideoCloseResult {
  /** 自基础库 2.1.0 起提供；true 表示完整看完 */
  readonly isEnded?: boolean;
}

export interface WxRewardedVideoAd {
  load(): Promise<void>;
  show(): Promise<void>;
  onClose(callback: (result?: WxRewardedVideoCloseResult) => void): void;
  offClose(callback?: (result?: WxRewardedVideoCloseResult) => void): void;
  onError(callback: (err: unknown) => void): void;
  offError(callback?: (err: unknown) => void): void;
}

export interface WxShareOptions {
  title?: string;
  imageUrl?: string;
  query?: string;
}

export interface WxApi {
  login(options: {
    success?: (res: WxLoginSuccess) => void;
    fail?: (err: unknown) => void;
  }): void;
  getSystemInfoSync(): WxSystemInfo;
  createRewardedVideoAd(options: { adUnitId: string }): WxRewardedVideoAd;
  /** 基础库 2.1.0+ 才提供；老版本可能不存在 */
  vibrateShort?(options: {
    type?: 'heavy' | 'medium' | 'light';
    success?: () => void;
    fail?: (err: unknown) => void;
  }): void;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: unknown): void;
  removeStorageSync(key: string): void;
  shareAppMessage(options: WxShareOptions): void;
  /** 隐藏右上角转发菜单；基础库 1.1.0+ */
  hideShareMenu?(options?: { success?: () => void; fail?: (err: unknown) => void }): void;
}

declare global {
  /** 微信小游戏运行时注入；非微信环境为 undefined */
  // eslint-disable-next-line no-var
  var wx: WxApi | undefined;
}

export {};
