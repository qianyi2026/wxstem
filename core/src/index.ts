/**
 * core 层统一出口。
 *
 * 约束（长期有效）：
 * - 只允许标准 TypeScript，不得 import 'cc'、'wx' 或访问浏览器全局对象；
 * - 必须能在 Node 中直接 import 并单测（tests/core-boundary.test.ts 会扫描）。
 */
export type {
  BatchValidationResult,
  BlockDef,
  CellPos,
  GeneratedLevel,
  LevelConfig,
  LevelIssue,
  LevelIssueCode,
  LevelValidationResult,
} from './level/types';

export { createRng } from './level/rng';
export type { Rng } from './level/rng';
export { generateLevel, placeholderOptionsFor } from './level/generator';
export type { GenerateLevelOptions } from './level/generator';
export { validateLevel, validateLevels } from './level/validator';

export { StackGame } from './game/stack-game';
export type {
  BoostKind,
  ClickRejectReason,
  ClickResult,
  GameEvent,
  GameStatus,
  ReviveResult,
  ShuffleResult,
  TraySlot,
} from './game/stack-game';

export {
  DEFAULT_AD_RULES,
  emptyRunAdUsage,
  evaluateAd,
  normalizeDaily,
  placementOf,
  recordAdUse,
  resolveRewardedPlayback,
} from './meta/ads';
export type {
  AdDecision,
  AdDenyReason,
  AdPlacement,
  AdPlaybackResult,
  AdRules,
  AdSource,
  DailyAdUsage,
  RewardPlacement,
  RunAdUsage,
} from './meta/ads';

export {
  completeLevel,
  createDefaultSave,
  EMPTY_ITEMS,
  parseSave,
  SAVE_KEY,
  SAVE_VERSION,
  withItems,
} from './meta/save';
export type { CompleteLevelParams, ItemInventory, ItemKind, LevelRecord, SaveDataV1 } from './meta/save';

export { SHOP_ITEMS, consumeItem, findShopItem, itemCount, purchaseItem } from './meta/shop';
export type { PurchaseResult, ShopItem, ShopRejectReason } from './meta/shop';

export { BufferedAnalytics, MemoryAnalytics } from './meta/analytics';
export type { Analytics, AnalyticsEvent, AnalyticsEventName, AnalyticsSink } from './meta/analytics';
