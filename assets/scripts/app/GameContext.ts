/**
 * 应用级上下文：平台适配、存档、局内状态与结算数据。
 * 页面只从这里拿依赖，避免各自直接 new 平台实现。
 *
 * 首版零采集零上报：analytics 使用 NoopAnalytics，接口保留但不启用。
 */
import { createPlatform } from '../generated/platform/index';
import { adUnitIdFor, hasAdUnit } from './AdConfig';
import type { PlatformAdapter } from '../generated/platform/index';
import {
  NoopAnalytics,
  SAVE_KEY,
  SavePersister,
  StackGame,
  clearItemRewardCount,
  completeLevel,
  createDefaultSave,
  emptyRunAdUsage,
  parseSave,
  recordAdUse,
  starsForRun,
} from '../generated/core/index';
import type {
  Analytics,
  ItemKind,
  LevelConfig,
  RewardPlacement,
  RunAdUsage,
  SaveDataV1,
} from '../generated/core/index';

export interface LevelResultData {
  readonly levelIndex: number;
  readonly levelId: string;
  readonly won: boolean;
  readonly moves: number;
  readonly coinsEarned: number;
  readonly stars: number;
  readonly itemReward: number;
  /** 该次结算是否已落盘；false 表示奖励只在内存，页面给非阻断提示（R3） */
  readonly saveOk?: boolean;
}

/** 金币消费结果：ok=扣费是否成立；saved=扣费是否已落盘（false 时仅内存生效） */
export interface SpendResult {
  readonly ok: boolean;
  readonly saved: boolean;
}

/** 最低环境（见 docs/wechat-api-compat.md）：微信 8.0.0 / 基础库 2.1.0（低于阈值只禁用广告，游戏可玩） */
const MIN_WECHAT_VERSION = '8.0.0';
const MIN_SDK_VERSION = '2.1.0';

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
  readonly analytics: Analytics = new NoopAnalytics();

  saveData: SaveDataV1 = createDefaultSave(todayKey());
  currentLevelIndex = 1;
  currentLevel: LevelConfig | null = null;
  lastResult: LevelResultData | null = null;
  runAds: RunAdUsage = emptyRunAdUsage();
  /** 当前对局实例：失败后进结算页仍保留，复活时复用并回到局内 */
  game: StackGame | null = null;
  /** 广告环境是否可用（版本过低或平台不支持时为 false，走金币降级） */
  adSupported = true;
  /** 复活后回到局内时置 true，GamePage 据此复用未完成的对局 */
  resumeRequested = false;
  /** 本局是否已经用过复活（广告或金币降级都算） */
  runRevived = false;
  /** 本局是否使用过局内道具（撤回/洗牌/移出；广告增益不计） */
  runItemUsed = false;
  /** 是否存在未落盘的改动（仅状态标记，不阻断游戏；下次写入继续尝试） */
  pendingSave = false;

  /** 存档写入器：失败重试一次（下一帧），过期请求丢弃（R3 / R4 OBS-02） */
  private readonly persister: SavePersister;
  /** 关键节点写入失败的一次性提示，由页面取走展示（R4 OBS-01） */
  private saveNotice: string | null = null;

  constructor(platform: PlatformAdapter = createPlatform()) {
    this.platform = platform;
    this.persister = new SavePersister((save) => this.platform.storage.set(SAVE_KEY, save));
  }

  get today(): string {
    return todayKey();
  }

  /** 当前点位是否可拉起真实激励视频（版本 + 配置双条件） */
  canShowAd(placement: RewardPlacement): boolean {
    return this.adSupported && hasAdUnit(placement);
  }

  /** 当前点位的广告位 ID；未配置时为空串（不会拉起广告） */
  adUnitId(placement: RewardPlacement): string {
    return adUnitIdFor(placement);
  }

  /** 供 evaluateAd / normalizeDaily 使用的每日计数视图 */
  get dailyAds(): { date: string; usedToday: number } {
    return { date: this.saveData.adDailyDate, usedToday: this.saveData.adDailyCount };
  }

  async boot(): Promise<void> {
    const raw = await this.platform.storage.get<unknown>(SAVE_KEY);
    this.saveData = parseSave(raw, this.today);
    try {
      const info = await this.platform.getSystemInfo();
      this.adSupported =
        this.platform.name === 'mock' ||
        (versionAtLeast(info.appVersion, MIN_WECHAT_VERSION) && versionAtLeast(info.sdkVersion, MIN_SDK_VERSION));
    } catch {
      this.adSupported = false;
    }
    this.analytics.track('app_launch', { platform: this.platform.name });
  }

  /**
   * 存档落盘：失败重试一次（下一帧），二次失败只回落到内存态并返回 false。
   * 不抛错、不回滚 saveData，下一次写入仍写全量快照，因此不会重复发奖。
   * 被更新请求取代（superseded）时以更新那次的结果为准，不覆盖 pendingSave。
   */
  async persist(): Promise<boolean> {
    const outcome = await this.persister.persist(this.saveData);
    if (!outcome.superseded) {
      this.pendingSave = !outcome.ok;
    }
    this.analytics.track('save_write', {
      level: this.saveData.unlockedLevel,
      ok: outcome.ok,
      attempts: outcome.attempts,
      superseded: outcome.superseded === true,
    });
    return outcome.ok;
  }

  /** 取走一次性的写入失败提示（页面展示后清空）；没有则返回 null */
  takeSaveNotice(): string | null {
    const notice = this.saveNotice;
    this.saveNotice = null;
    return notice;
  }

  /** 页面进入埋点：首版 Noop，不会上报 */
  enterPage(page: string, props: Record<string, string | number | boolean> = {}): void {
    this.analytics.track('page_enter', { page, ...props });
  }

  /** 存档替换 + 落盘：商店、道具消耗、设置修改共用；返回是否写入成功 */
  async replaceSave(next: SaveDataV1): Promise<boolean> {
    this.saveData = next;
    return this.persist();
  }

  /** 开始新的一局（重试 / 下一关 / 首次进入都走这里） */
  startRun(level: LevelConfig, levelIndex: number): void {
    this.currentLevel = level;
    this.currentLevelIndex = levelIndex;
    this.game = new StackGame(level);
    this.runAds = emptyRunAdUsage();
    this.resumeRequested = false;
    this.runRevived = false;
    this.runItemUsed = false;
  }

  /** 失败：记录结算数据，对局实例保留给复活使用 */
  failRun(level: LevelConfig, levelIndex: number, moves: number): void {
    this.lastResult = {
      levelIndex,
      levelId: level.id,
      won: false,
      moves,
      coinsEarned: 0,
      stars: 0,
      itemReward: 0,
    };
  }

  /** 复活并标记回到局内；返回是否成功 */
  reviveRun(): boolean {
    if (!this.game || this.game.status !== 'lost') {
      return false;
    }
    const revived = this.game.revive(3);
    if (revived.ok) {
      this.resumeRequested = true;
      this.runRevived = true;
    }
    return revived.ok;
  }

  async finishLevel(level: LevelConfig, levelIndex: number, moves: number): Promise<number> {
    const before = this.saveData.coins;
    const previous = this.saveData.levels[level.id];
    const firstClear = !previous || !previous.cleared;
    // R-02 四条件：复活或用道具 = 1★；干净通关 2★；再有 3 连击 3★
    const stars = starsForRun({
      revived: this.runRevived,
      usedItem: this.runItemUsed,
      maxCombo: this.game ? this.game.maxCombo : 0,
    });
    this.saveData = completeLevel(this.saveData, {
      levelId: level.id,
      levelIndex,
      moves,
      today: this.today,
      starRating: stars,
    });
    const saveOk = await this.persist();
    const coinsEarned = this.saveData.coins - before;
    this.lastResult = {
      levelIndex,
      levelId: level.id,
      won: true,
      moves,
      coinsEarned,
      stars,
      itemReward: clearItemRewardCount({ stars, levelIndex, firstClear }),
      saveOk,
    };
    return coinsEarned;
  }

  /**
   * 记录一次广告使用（仅完整观看后调用），写入单局与每日计数。
   * 返回落盘结果；失败时奖励已在内存、下次写入继续尝试，不重复计次（R3）。
   */
  async recordAd(kind: RewardPlacement): Promise<boolean> {
    const recorded = recordAdUse(kind, this.runAds, this.dailyAds, this.today);
    this.runAds = recorded.run;
    this.saveData = {
      ...this.saveData,
      adDailyDate: recorded.daily.date,
      adDailyCount: recorded.daily.usedToday,
      adTotalUsed: this.saveData.adTotalUsed + 1,
    };
    this.analytics.track('ad_result', { placement: kind, total: this.runAds.total });
    const saved = await this.persist();
    if (!saved) {
      this.saveNotice = '存档保存失败，奖励已保留，稍后自动重试';
    }
    return saved;
  }

  /** 标记本局使用过道具（影响星级条件 B；广告增益不调用） */
  markItemUsed(): void {
    this.runItemUsed = true;
  }

  /**
   * 金币降级消费：不足时返回 ok=false，且不落盘。
   * 落盘失败不回滚内存扣费（不阻断继续游戏），saved=false 由页面做非阻断提示；
   * 重试只重写同一份扣后快照，不会重复扣费（R4 OBS-01）。
   */
  async spendCoins(amount: number): Promise<SpendResult> {
    if (this.saveData.coins < amount) {
      return { ok: false, saved: true };
    }
    const saved = await this.replaceSave({ ...this.saveData, coins: this.saveData.coins - amount });
    if (!saved) {
      this.saveNotice = '存档保存失败，扣费已保留，稍后自动重试';
    }
    return { ok: true, saved };
  }

  /** 消耗一个库存道具；落盘失败同样保留内存结果 */
  async consumeItem(item: ItemKind): Promise<boolean> {
    const count = this.saveData.items[item];
    if (count <= 0) {
      return false;
    }
    await this.replaceSave({ ...this.saveData, items: { ...this.saveData.items, [item]: count - 1 } });
    return true;
  }
}

/** 语义化版本比较：a >= b 返回 true */
export function versionAtLeast(a: string, b: string): boolean {
  if (!a || !b) {
    return false;
  }
  const left = a.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const right = b.split('.').map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l !== r) {
      return l > r;
    }
  }
  return true;
}
