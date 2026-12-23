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
export { LEVEL_SPECS } from './level/catalog';
export type { LevelSpec } from './level/catalog';
export { validateLevel, validateLevels } from './level/validator';

export {
  BASE_SLOTS,
  COMBO_TARGET,
  COMBO_WINDOW_MS,
  MAX_REMOVE_PER_RUN,
  MAX_SHUFFLE_PER_RUN,
  MAX_SLOTS,
  MAX_UNDO_PER_RUN,
  REVIVE_CLEAR_COUNT,
  StackGame,
} from './game/stack-game';
export type {
  BoostKind,
  ClickRejectReason,
  ClickResult,
  GameEvent,
  GameStatus,
  ItemRejectReason,
  LoseReason,
  RemoveResult,
  ReviveResult,
  ShuffleResult,
  TraySlot,
  UndoResult,
} from './game/stack-game';

export {
  DEFAULT_AD_RULES,
  DEGRADE_COSTS,
  canPayDegrade,
  degradeCost,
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
  CLEAR_COINS,
  INITIAL_COINS,
  INITIAL_ITEMS,
  ITEM_KINDS,
  MAX_COINS,
  MAX_ITEM_COUNT,
  REPLAY_CLEAR_COINS,
  clearCoins,
  firstClearItemCount,
  rewardItemFor,
  starsForRun,
} from './meta/economy';
export type { StarRunInput } from './meta/economy';

export {
  SAVE_KEY,
  SAVE_VERSION,
  clearItemRewardCount,
  completeLevel,
  createDefaultSave,
  parseSave,
} from './meta/save';
export type {
  CompleteLevelParams,
  ItemInventory,
  ItemKind,
  LevelRecord,
  SaveDataV1,
  SaveSettings,
} from './meta/save';

export { SHOP_ITEMS, consumeItem, findShopItem, itemCount, purchaseItem } from './meta/shop';
export type { PurchaseResult, ShopItem, ShopRejectReason } from './meta/shop';

export { BufferedAnalytics, MemoryAnalytics, NoopAnalytics } from './meta/analytics';
export { ActionLock } from './meta/action-lock';
export { SavePersister } from './meta/persistence';
export type { PersistOptions, PersistOutcome, SaveWriter } from './meta/persistence';
export { validateAdsConfig } from './meta/ads-config';
export type { AdsConfigShape, AdsConfigValidation } from './meta/ads-config';
export { failSlotHint, planAdOutcome, shouldConfirmLeave, starStates } from './meta/ui-policy';
export { paginatePrivacySections, validatePrivacyDocument } from './meta/privacy';
export type { PrivacyBlock, PrivacyBlockType, PrivacyDocument, PrivacySection, PrivacyValidation } from './meta/privacy';
export type { AdOutcomeAction, RewardedOutcome } from './meta/ui-policy';
export type { Analytics, AnalyticsEvent, AnalyticsEventName, AnalyticsSink } from './meta/analytics';
export {
  COLLECTION_ITEMS,
  COLLECTION_MAX_COUNT,
  COLLECTION_STAR_THRESHOLDS,
  COLLECTION_VERSION,
  collectionIdOf,
  collectionStars,
  collectionSummary,
  collectionUnlockedCount,
  createEmptyCollection,
  parseCollection,
  recordCollectionRun,
} from './meta/collection';
export type { CollectionData, CollectionItem, CollectionMeta, CollectionRunResult, CollectionSummary } from './meta/collection';
