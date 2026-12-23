/**
 * 本地存档结构（v1，单键 `save_v1`）。
 * 只依赖标准 TS；读写由 platform.storage 负责。
 *
 * 对应《玩法规格补充说明 v1.0》Q-13：
 * - 仅本地、不跨端；
 * - 越界钳制：关卡 [1,40]、金币 [0,999999]、每日计数 [0,20]、道具 [0,99]、星级 [0,3]；
 * - 单局广告计数与 +3 槽 buff 不落盘。
 */
import { normalizeDaily } from './ads';
import {
  INITIAL_COINS,
  INITIAL_ITEMS,
  MAX_ITEM_COUNT,
  clampCoins,
  clearCoins,
  firstClearItemCount,
  grantItem,
  rewardItemFor,
  starsForClear,
} from './economy';

export const SAVE_KEY = 'save_v1';
export const SAVE_VERSION = 1 as const;

/** 道具类型：撤回 / 洗牌 / 移出 */
export type ItemKind = 'undo' | 'shuffle' | 'remove';

export interface ItemInventory {
  readonly undo: number;
  readonly shuffle: number;
  readonly remove: number;
}

export interface LevelRecord {
  readonly cleared: boolean;
  readonly bestMoves: number;
  readonly stars: number;
}

export interface SaveSettings {
  readonly sound: boolean;
  readonly vibrate: boolean;
}

export interface SaveDataV1 {
  readonly version: 1;
  readonly unlockedLevel: number;
  readonly coins: number;
  /** 关卡明细（内部表示，与 levelStars / levelFirstClear 同源） */
  readonly levels: Record<string, LevelRecord>;
  /** 40 关星级，索引 = 关卡序号 - 1（Q-13 必含字段） */
  readonly levelStars: readonly number[];
  /** 40 关是否首通，索引 = 关卡序号 - 1（Q-13 必含字段） */
  readonly levelFirstClear: readonly boolean[];
  /** 每日广告计数日期戳 adDailyDate（Q-13 必含字段） */
  readonly adDailyDate: string;
  /** 每日广告已用次数 adDailyCount，上限 20 */
  readonly adDailyCount: number;
  /** 历史累计广告次数（仅本地统计） */
  readonly adTotalUsed: number;
  readonly settings: SaveSettings;
  readonly items: ItemInventory;
  /** 新手引导是否已完成（仅首装第一次进第 1 关出现） */
  readonly tutorialDone: boolean;
}

export function createDefaultSave(today: string): SaveDataV1 {
  return {
    version: 1,
    unlockedLevel: 1,
    coins: INITIAL_COINS,
    levels: {},
    levelStars: new Array<number>(40).fill(0),
    levelFirstClear: new Array<boolean>(40).fill(false),
    adDailyDate: today,
    adDailyCount: 0,
    adTotalUsed: 0,
    settings: { sound: true, vibrate: true },
    items: { ...INITIAL_ITEMS },
    tutorialDone: false,
  };
}

/**
 * 容错解析：字段缺失/类型错误时回退默认值。
 * 版本迁移骨架：当前仅支持 v1，后续版本在这里逐级升级。
 */
export function parseSave(raw: unknown, today: string, maxLevel = 40): SaveDataV1 {
  const defaults = createDefaultSave(today);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const data = raw as Record<string, unknown>;
  if (data.version !== SAVE_VERSION) {
    return defaults;
  }

  const levelRecords: Record<string, LevelRecord> = {};
  if (data.levels && typeof data.levels === 'object') {
    for (const [key, value] of Object.entries(data.levels as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') {
        continue;
      }
      const record = value as Record<string, unknown>;
      levelRecords[key] = {
        cleared: record.cleared === true,
        bestMoves: toNonNegativeInt(record.bestMoves),
        stars: Math.min(3, toNonNegativeInt(record.stars)),
      };
    }
  }

  // 兼容旧字段 ads{date,usedToday,totalUsed}，新字段 adDailyDate / adDailyCount / adTotalUsed
  const legacyAds = (data.ads && typeof data.ads === 'object' ? data.ads : {}) as Record<string, unknown>;
  const ads = normalizeDaily(
    {
      date:
        typeof data.adDailyDate === 'string'
          ? data.adDailyDate
          : typeof legacyAds.date === 'string'
            ? legacyAds.date
            : today,
      usedToday: toNonNegativeInt(data.adDailyCount ?? legacyAds.usedToday),
    },
    today,
  );

  const levelStars = new Array<number>(maxLevel).fill(0);
  const levelFirstClear = new Array<boolean>(maxLevel).fill(false);
  for (const [key, record] of Object.entries(levelRecords)) {
    const index = Number(key.slice(1)) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= maxLevel) {
      continue;
    }
    levelStars[index] = record.stars;
    levelFirstClear[index] = record.cleared;
  }
  if (Array.isArray(data.levelStars)) {
    for (let i = 0; i < maxLevel; i += 1) {
      levelStars[i] = Math.min(3, toNonNegativeInt((data.levelStars as unknown[])[i]));
    }
  }
  if (Array.isArray(data.levelFirstClear)) {
    for (let i = 0; i < maxLevel; i += 1) {
      levelFirstClear[i] = (data.levelFirstClear as unknown[])[i] === true;
    }
  }

  const settingsRaw = (data.settings && typeof data.settings === 'object' ? data.settings : {}) as Record<string, unknown>;
  const itemsRaw = (data.items && typeof data.items === 'object' ? data.items : {}) as Record<string, unknown>;
  return {
    version: 1,
    unlockedLevel: clamp(toNonNegativeInt(data.unlockedLevel) || 1, 1, maxLevel),
    coins: clampCoins(toNonNegativeInt(data.coins)),
    levels: levelRecords,
    levelStars,
    levelFirstClear,
    adDailyDate: ads.date,
    adDailyCount: ads.usedToday,
    adTotalUsed: toNonNegativeInt(data.adTotalUsed ?? legacyAds.totalUsed),
    settings: {
      sound: settingsRaw.sound !== false,
      vibrate: settingsRaw.vibrate !== false,
    },
    items: {
      undo: toItemCount(itemsRaw.undo, defaults.items.undo),
      shuffle: toItemCount(itemsRaw.shuffle, defaults.items.shuffle),
      remove: toItemCount(itemsRaw.remove, defaults.items.remove),
    },
    tutorialDone: data.tutorialDone === true,
  };
}

export interface CompleteLevelParams {
  readonly levelId: string;
  readonly levelIndex: number;
  readonly moves: number;
  readonly today: string;
  readonly maxLevel?: number;
  /** 方块数：用于推导星级；缺省按 3★ 处理 */
  readonly blockCount?: number;
  readonly starRating?: number;
}

/**
 * 通关结算（Q-07 / Q-08）：
 * - 首通按星级发 20/30/40，首通 2★ 及以上再发道具（爽关 +1）；
 * - 重玩固定 10 金币，不重复发首通奖励；
 * - 星级只升不降，最好步数只减不增。
 */
export function completeLevel(save: SaveDataV1, params: CompleteLevelParams): SaveDataV1 {
  const maxLevel = params.maxLevel ?? 40;
  const previous = save.levels[params.levelId];
  const firstClear = !previous || !previous.cleared;
  const stars = params.starRating ?? (params.blockCount ? starsForClear(params.blockCount, params.moves) : 3);
  const coinsEarned = clearCoins(stars, firstClear);

  let items = save.items;
  if (firstClear) {
    const rewardCount = firstClearItemCount(stars, params.levelIndex);
    for (let i = 0; i < rewardCount; i += 1) {
      items = grantItem(items, rewardItemFor(params.levelIndex + i, stars));
    }
  }

  const levelStars = [...save.levelStars];
  const levelFirstClear = [...save.levelFirstClear];
  const arrayIndex = params.levelIndex - 1;
  if (arrayIndex >= 0 && arrayIndex < maxLevel) {
    levelStars[arrayIndex] = Math.max(levelStars[arrayIndex] ?? 0, clamp(stars, 0, 3));
    levelFirstClear[arrayIndex] = true;
  }

  return {
    ...save,
    unlockedLevel: clamp(Math.max(save.unlockedLevel, params.levelIndex + 1), 1, maxLevel),
    coins: clampCoins(save.coins + coinsEarned),
    levels: {
      ...save.levels,
      [params.levelId]: {
        cleared: true,
        bestMoves: previous && previous.cleared ? Math.min(previous.bestMoves, params.moves) : params.moves,
        stars: Math.max(previous?.stars ?? 0, clamp(stars, 0, 3)),
      },
    },
    levelStars,
    levelFirstClear,
    items,
  };
}

/** 首通额外奖励数量（结算页展示用） */
export function clearItemRewardCount(params: { stars: number; levelIndex: number; firstClear: boolean }): number {
  return params.firstClear ? firstClearItemCount(params.stars, params.levelIndex) : 0;
}

function toNonNegativeInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/** 道具字段缺失时回退初始值；字段存在但非法时按 0 处理 */
function toItemCount(value: unknown, fallback: number): number {
  if (value === undefined || value === null) {
    return fallback;
  }
  return Math.min(MAX_ITEM_COUNT, toNonNegativeInt(value));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
