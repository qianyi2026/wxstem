/**
 * 应用级上下文：平台适配、存档、埋点、局内临时状态。
 * 页面只从这里拿依赖，避免各自直接 new 平台实现。
 */
import { createPlatform } from '../generated/platform/index';
import type { PlatformAdapter } from '../generated/platform/index';
import {
  BufferedAnalytics,
  MemoryAnalytics,
  SAVE_KEY,
  completeLevel,
  createDefaultSave,
  emptyRunAdUsage,
  parseSave,
} from '../generated/core/index';
import type {
  Analytics,
  LevelConfig,
  RunAdUsage,
  SaveDataV1,
} from '../generated/core/index';

export interface LevelResultData {
  readonly levelIndex: number;
  readonly levelId: string;
  readonly won: boolean;
  readonly moves: number;
  readonly coinsEarned: number;
}

export function todayKey(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export class GameContext {
  private static shared: GameContext | null = null;

  static get instance(): GameContext {
    if (!GameContext.shared) {
      GameContext.shared = new GameContext();
    }
    return GameContext.shared;
  }

  readonly platform: PlatformAdapter;
  readonly analytics: Analytics;
  readonly memoryAnalytics = new MemoryAnalytics();

  saveData: SaveDataV1 = createDefaultSave(todayKey());
  currentLevelIndex = 1;
  currentLevel: LevelConfig | null = null;
  lastResult: LevelResultData | null = null;
  runAds: RunAdUsage = emptyRunAdUsage();

  private constructor() {
    this.platform = createPlatform();
    this.analytics = new BufferedAnalytics(this.memoryAnalytics, 20);
  }

  get today(): string {
    return todayKey();
  }

  async boot(): Promise<void> {
    const raw = await this.platform.storage.get<unknown>(SAVE_KEY);
    this.saveData = parseSave(raw, this.today);
    this.analytics.track('app_launch', { platform: this.platform.name });
  }

  async persist(): Promise<void> {
    await this.platform.storage.set(SAVE_KEY, this.saveData);
    this.analytics.track('save_write', { level: this.saveData.unlockedLevel });
  }

  /** 页面进入埋点：八个页面统一从这里上报，便于核对漏斗 */
  enterPage(page: string, props: Record<string, string | number | boolean> = {}): void {
    this.analytics.track('page_enter', { page, ...props });
  }

  /** 存档替换 + 落盘：商店、道具消耗、设置修改共用 */
  async replaceSave(next: SaveDataV1): Promise<void> {
    this.saveData = next;
    await this.persist();
  }

  resetRunAds(): void {
    this.runAds = emptyRunAdUsage();
  }

  async finishLevel(level: LevelConfig, levelIndex: number, moves: number): Promise<number> {
    const before = this.saveData.coins;
    this.saveData = completeLevel(this.saveData, {
      levelId: level.id,
      levelIndex,
      moves,
      today: this.today,
    });
    await this.persist();
    this.lastResult = {
      levelIndex,
      levelId: level.id,
      won: true,
      moves,
      coinsEarned: this.saveData.coins - before,
    };
    return this.saveData.coins - before;
  }
}
