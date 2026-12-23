/**
 * 本地存档结构（v1）。
 * 只依赖标准 TS；读写由 platform.storage 负责。
 */
import type { DailyAdUsage } from './ads';
import { normalizeDaily } from './ads';

export const SAVE_KEY = 'diebaoshi.save.v1';
export const SAVE_VERSION = 1 as const;

export interface LevelRecord {
  readonly cleared: boolean;
  readonly bestMoves: number;
  readonly stars: number;
}

/** 商店道具库存：与商店商品一一对应，局内可替代激励视频使用 */
export type ItemKind = 'revive' | 'shuffle' | 'slots';

export interface ItemInventory {
  readonly revive: number;
  readonly shuffle: number;
  readonly slots: number;
}

export const EMPTY_ITEMS: ItemInventory = { revive: 0, shuffle: 0, slots: 0 };

export interface SaveDataV1 {
  readonly version: 1;
  readonly unlockedLevel: number;
  readonly coins: number;
  readonly levels: Record<string, LevelRecord>;
  readonly ads: DailyAdUsage & { readonly totalUsed: number };
  readonly settings: { readonly sound: boolean; readonly vibration: boolean };
  readonly items: ItemInventory;
}

export function createDefaultSave(today: string): SaveDataV1 {
  return {
    version: 1,
    unlockedLevel: 1,
    coins: 0,
    levels: {},
    ads: { date: today, usedToday: 0, totalUsed: 0 },
    settings: { sound: true, vibration: true },
    items: { ...EMPTY_ITEMS },
  };
}

/** 道具变更后返回新存档（保持不可变写法，便于埋点对比前后值） */
export function withItems(save: SaveDataV1, items: ItemInventory): SaveDataV1 {
  return { ...save, items: { ...items } };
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

  const adsRaw = (data.ads && typeof data.ads === 'object' ? data.ads : {}) as Record<string, unknown>;
  const ads = normalizeDaily(
    {
      date: typeof adsRaw.date === 'string' ? adsRaw.date : today,
      usedToday: toNonNegativeInt(adsRaw.usedToday),
    },
    today,
  );

  const settingsRaw = (data.settings && typeof data.settings === 'object' ? data.settings : {}) as Record<string, unknown>;
  const itemsRaw = (data.items && typeof data.items === 'object' ? data.items : {}) as Record<string, unknown>;
  return {
    version: 1,
    unlockedLevel: clamp(toNonNegativeInt(data.unlockedLevel) || 1, 1, maxLevel),
    coins: toNonNegativeInt(data.coins),
    levels: levelRecords,
    ads: { ...ads, totalUsed: toNonNegativeInt(adsRaw.totalUsed) },
    settings: {
      sound: settingsRaw.sound !== false,
      vibration: settingsRaw.vibration !== false,
    },
    items: {
      revive: toNonNegativeInt(itemsRaw.revive),
      shuffle: toNonNegativeInt(itemsRaw.shuffle),
      slots: toNonNegativeInt(itemsRaw.slots),
    },
  };
}

export interface CompleteLevelParams {
  readonly levelId: string;
  readonly levelIndex: number;
  readonly moves: number;
  readonly today: string;
  readonly maxLevel?: number;
  readonly starRating?: number;
}

/** 通关结算：解锁下一关、累计金币、记录最好步数 */
export function completeLevel(save: SaveDataV1, params: CompleteLevelParams): SaveDataV1 {
  const maxLevel = params.maxLevel ?? 40;
  const previous = save.levels[params.levelId];
  const firstClear = !previous || !previous.cleared;
  const stars = clamp(params.starRating ?? 3, 0, 3);

  return {
    ...save,
    unlockedLevel: clamp(Math.max(save.unlockedLevel, params.levelIndex + 1), 1, maxLevel),
    coins: save.coins + (firstClear ? 10 : 2),
    levels: {
      ...save.levels,
      [params.levelId]: {
        cleared: true,
        bestMoves: previous && previous.cleared ? Math.min(previous.bestMoves, params.moves) : params.moves,
        stars: Math.max(previous?.stars ?? 0, stars),
      },
    },
  };
}

function toNonNegativeInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
