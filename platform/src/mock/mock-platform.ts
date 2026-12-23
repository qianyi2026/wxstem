/**
 * Mock 平台实现：Node 单测、非微信环境预览时使用。
 * 全部状态保存在内存，不落盘、不联网。
 */
import type {
  LoginResult,
  PlatformAdapter,
  RewardedVideoResult,
  ShareOptions,
  ShareResult,
  StorageLike,
  SystemInfo,
} from '../types';

export interface MockPlatformOptions {
  /** 激励视频返回状态，默认 watched；测试 closed / unavailable 分支时改这里 */
  readonly rewardedStatus?: 'watched' | 'closed' | 'unavailable';
  /** 兼容旧参数：false 等价于 closed */
  readonly rewardedWatched?: boolean;
  readonly systemInfo?: Partial<SystemInfo>;
}

const DEFAULT_SYSTEM_INFO: SystemInfo = {
  platform: 'devtools',
  screenWidth: 720,
  screenHeight: 1280,
  pixelRatio: 2,
  safeArea: { left: 0, top: 0, width: 720, height: 1280 },
  appVersion: '8.0.30',
  sdkVersion: '2.19.0',
};

export class MockPlatform implements PlatformAdapter {
  readonly name = 'mock' as const;
  readonly storage: StorageLike;
  /** 记录分享调用，便于单测断言 */
  readonly sharedOptions: ShareOptions[] = [];
  /** 记录震动次数，便于单测断言 */
  vibrateCount = 0;
  /** 记录隐藏转发菜单调用次数 */
  hideShareMenuCount = 0;

  private readonly data = new Map<string, string>();
  private readonly systemInfo: SystemInfo;
  private readonly rewardedStatus: 'watched' | 'closed' | 'unavailable';
  private loginSeq = 0;

  constructor(options: MockPlatformOptions = {}) {
    this.systemInfo = { ...DEFAULT_SYSTEM_INFO, ...options.systemInfo };
    this.rewardedStatus = options.rewardedStatus ?? (options.rewardedWatched === false ? 'closed' : 'watched');
    this.storage = {
      get: async <T>(key: string): Promise<T | null> => {
        const raw = this.data.get(key);
        return raw === undefined ? null : (JSON.parse(raw) as T);
      },
      set: async <T>(key: string, value: T): Promise<void> => {
        this.data.set(key, JSON.stringify(value));
      },
      remove: async (key: string): Promise<void> => {
        this.data.delete(key);
      },
    };
  }

  async getSystemInfo(): Promise<SystemInfo> {
    return this.systemInfo;
  }

  async login(): Promise<LoginResult> {
    this.loginSeq += 1;
    return { code: `mock-code-${this.loginSeq}` };
  }

  async showRewardedVideo(adUnitId: string): Promise<RewardedVideoResult> {
    if (adUnitId.trim().length === 0) {
      return { status: 'unavailable' };
    }
    return { status: this.rewardedStatus };
  }

  hideShareMenu(): void {
    this.hideShareMenuCount += 1;
  }

  async share(options: ShareOptions): Promise<ShareResult> {
    this.sharedOptions.push(options);
    return { ok: true };
  }

  async vibrateShort(): Promise<void> {
    this.vibrateCount += 1;
  }
}
