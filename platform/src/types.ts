/**
 * 平台能力适配接口。
 *
 * 业务层只依赖本文件的 PlatformAdapter，不直接触碰 wx / cc。
 * - wechat：真机与微信开发者工具中的实现；
 * - mock：Node 单测与编辑器预览用的内存实现。
 */

export type PlatformName = 'wechat' | 'mock';

export interface SafeArea {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface SystemInfo {
  readonly platform: 'ios' | 'android' | 'devtools' | 'unknown';
  readonly screenWidth: number;
  readonly screenHeight: number;
  readonly pixelRatio: number;
  readonly safeArea: SafeArea | null;
  /** 微信客户端版本，如 8.0.30 */
  readonly appVersion: string;
  /** 基础库版本，如 2.19.0；非微信环境给 mock 值 */
  readonly sdkVersion: string;
}

export interface LoginResult {
  /** 微信登录 code，由业务后端换取 openid / session_key */
  readonly code: string;
}

export interface RewardedVideoResult {
  /** 是否完整看完；未看完不应发放奖励 */
  readonly watched: boolean;
}

export interface ShareOptions {
  readonly title: string;
  readonly imageUrl?: string;
  readonly query?: string;
}

export interface ShareResult {
  /** 微信不提供分享成功回调，这里仅表示分享面板已调起 */
  readonly ok: boolean;
}

export interface StorageLike {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface PlatformAdapter {
  readonly name: PlatformName;
  getSystemInfo(): Promise<SystemInfo>;
  login(): Promise<LoginResult>;
  /** 播放激励视频；广告位 ID 由运营/平台后台配置 */
  showRewardedVideo(adUnitId: string): Promise<RewardedVideoResult>;
  /** 短震动；不支持或失败时静默降级，不打断游戏流程 */
  vibrateShort(): Promise<void>;
  readonly storage: StorageLike;
  share(options: ShareOptions): Promise<ShareResult>;
}
