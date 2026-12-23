/**
 * 杂货图鉴（阿乐方案 C：解锁用首见，星级用累计次数）。
 *
 * - 存档字段 `collection = { v:1, items:{ "01":{c,ts} }, badge:false }`；
 * - `c` = 该图案累计消除数，`ts` = 首次解锁时间（秒）；
 * - 星级不落库：10 / 40 / 120 次由 `c` 实时计算；
 * - 老存档无该字段时初始化为空，不做历史回填（避免凭空发奖）。
 */

export const COLLECTION_VERSION = 1 as const;
/** 三星阈值：累计消除 10 / 40 / 120 次 */
export const COLLECTION_STAR_THRESHOLDS: readonly number[] = [10, 40, 120];
export const COLLECTION_ID_PATTERN = /^(0[1-9])$/;
/** `c` 的存储上限，防止异常存档把数字撑爆 */
export const COLLECTION_MAX_COUNT = 1_000_000;

export interface CollectionItem {
  /** 累计消除数 */
  readonly c: number;
  /** 首次解锁时间戳（秒） */
  readonly ts: number;
}

export interface CollectionData {
  readonly v: 1;
  readonly items: Readonly<Record<string, CollectionItem>>;
  /** 9/9 纪念徽章 */
  readonly badge: boolean;
}

export interface CollectionMeta {
  readonly id: string;
  /** 对应图案编号 1..9 */
  readonly pattern: number;
  readonly name: string;
  /** 图鉴文案（原文照抄 art-v2 文案表，≤12 字） */
  readonly desc: string;
}

/** 九件物件：编号、名称、图鉴描述（原文，不改写） */
export const COLLECTION_ITEMS: readonly CollectionMeta[] = [
  { id: '01', pattern: 1, name: '水杯', desc: '装得下今天的咖啡' },
  { id: '02', pattern: 2, name: '相机', desc: '拍下没对好焦的下午' },
  { id: '03', pattern: 3, name: '耳机', desc: '单曲循环到天亮' },
  { id: '04', pattern: 4, name: '钥匙', desc: '开的门其实不多' },
  { id: '05', pattern: 5, name: '剪刀', desc: '剪掉多余的那半' },
  { id: '06', pattern: 6, name: '雨伞', desc: '只够遮一个人' },
  { id: '07', pattern: 7, name: '手套', desc: '另一只还在找' },
  { id: '08', pattern: 8, name: '甜甜圈', desc: '中间的空也算圆满' },
  { id: '09', pattern: 9, name: '香蕉', desc: '弯着也是种态度' },
];

export function createEmptyCollection(): CollectionData {
  return { v: COLLECTION_VERSION, items: {}, badge: false };
}

/** 图案编号 → 图鉴编号（1 → "01"） */
export function collectionIdOf(pattern: number): string {
  return String(pattern).padStart(2, '0');
}

/**
 * 容错解析：缺失 / 类型错误 / 越界都回退为空或钳制，不抛错。
 * 只接受 01..09 的已知编号，未知键直接丢弃。
 */
export function parseCollection(raw: unknown): CollectionData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyCollection();
  }
  const data = raw as Record<string, unknown>;
  if (data.v !== undefined && data.v !== COLLECTION_VERSION) {
    return createEmptyCollection();
  }
  const items: Record<string, CollectionItem> = {};
  if (data.items && typeof data.items === 'object' && !Array.isArray(data.items)) {
    for (const [key, value] of Object.entries(data.items as Record<string, unknown>)) {
      if (!COLLECTION_ID_PATTERN.test(key) || !value || typeof value !== 'object') {
        continue;
      }
      const record = value as Record<string, unknown>;
      const c = toClampedCount(record.c);
      // c=0 视为没有有效记录（未解锁），不占位
      if (c <= 0) {
        continue;
      }
      items[key] = { c, ts: toTimestamp(record.ts) };
    }
  }
  return { v: COLLECTION_VERSION, items, badge: data.badge === true };
}

/** 累计消除数 → 收藏印星数（0..3），不落库 */
export function collectionStars(count: number): number {
  let stars = 0;
  for (const threshold of COLLECTION_STAR_THRESHOLDS) {
    if (count >= threshold) {
      stars += 1;
    }
  }
  return stars;
}

export interface CollectionSummary {
  /** 已解锁件数（0..9） */
  readonly unlocked: number;
  /** 九件收藏印总数（0..27） */
  readonly totalStars: number;
  /** 距离集齐还差几件 */
  readonly remaining: number;
}

export function collectionSummary(collection: CollectionData): CollectionSummary {
  let unlocked = 0;
  let totalStars = 0;
  for (const meta of COLLECTION_ITEMS) {
    const item = collection.items[meta.id];
    if (!item) {
      continue;
    }
    unlocked += 1;
    totalStars += collectionStars(item.c);
  }
  return { unlocked, totalStars, remaining: COLLECTION_ITEMS.length - unlocked };
}

export interface CollectionRunResult {
  readonly collection: CollectionData;
  /** 本局首次解锁的图鉴编号（按图案顺序） */
  readonly unlockedIds: readonly string[];
  /** 本局带来首次解锁的图案编号 */
  readonly unlockedPatterns: readonly number[];
}

/**
 * 结算时按「本局消除过的图案」累加 `c`：
 * - 首次出现即解锁（写入 ts）；
 * - 已解锁的只累加，不覆盖首次时间；
 * - 集齐 9 件自动点亮 badge。
 */
export function recordCollectionRun(
  collection: CollectionData,
  countsByPattern: ReadonlyMap<number, number> | Readonly<Record<number, number>>,
  nowSec: number,
): CollectionRunResult {
  const entries: Array<[number, number]> =
    countsByPattern instanceof Map
      ? [...countsByPattern.entries()]
      : Object.entries(countsByPattern).map(([key, value]) => [Number(key), Number(value)]);
  const items: Record<string, CollectionItem> = { ...collection.items };
  const unlockedIds: string[] = [];
  const unlockedPatterns: number[] = [];
  for (const [pattern, count] of entries.sort((a, b) => a[0] - b[0])) {
    if (!Number.isInteger(pattern) || pattern < 1 || pattern > COLLECTION_ITEMS.length) {
      continue;
    }
    const delta = Math.floor(count);
    if (!Number.isFinite(delta) || delta <= 0) {
      continue;
    }
    const id = collectionIdOf(pattern);
    const previous = items[id];
    if (!previous) {
      unlockedIds.push(id);
      unlockedPatterns.push(pattern);
      items[id] = { c: Math.min(COLLECTION_MAX_COUNT, delta), ts: toTimestamp(nowSec) };
    } else {
      items[id] = { c: Math.min(COLLECTION_MAX_COUNT, previous.c + delta), ts: previous.ts };
    }
  }
  const unlocked = COLLECTION_ITEMS.filter((meta) => items[meta.id] !== undefined).length;
  return {
    collection: { v: COLLECTION_VERSION, items, badge: unlocked >= COLLECTION_ITEMS.length },
    unlockedIds,
    unlockedPatterns,
  };
}

/** 清档确认文案用：已解锁件数 */
export function collectionUnlockedCount(collection: CollectionData): number {
  return COLLECTION_ITEMS.filter((meta) => collection.items[meta.id] !== undefined).length;
}

function toClampedCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.min(COLLECTION_MAX_COUNT, Math.max(0, Math.floor(value)));
}

function toTimestamp(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value)));
}
