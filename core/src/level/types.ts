/**
 * 关卡数据结构（v2，叠宝石玩法）。
 *
 * core 层约束不变：不得 import 'cc' / 'wx'，可在 Node 中直接单测。
 *
 * 玩法模型：
 * - 棋盘由若干层组成，方块占 (layer, row, col)；
 * - 同一格高层方块会遮住低层方块，只有该格最上层方块可点击；
 * - 点击进入 7 格收纳槽，按图案自动归位，同图案满 3 个立即消除；
 * - 清空棋盘即通关，槽满且无法消除即失败。
 */
import type { BlockDef, LevelConfig } from './schema';

export type { BlockDef, LevelConfig };

/** 棋盘单元格坐标 */
export interface CellPos {
  readonly layer: number;
  readonly row: number;
  readonly col: number;
}

/** 生成器输出（当前与 LevelConfig 同构，保留类型便于后续扩展参考解） */
export type GeneratedLevel = LevelConfig;

/** 关卡校验问题码 */
export type LevelIssueCode =
  | 'INVALID_SCHEMA_VERSION'
  | 'INVALID_SIZE'
  | 'NO_BLOCKS'
  | 'TOO_MANY_BLOCKS'
  | 'INVALID_BLOCK'
  | 'DUPLICATE_BLOCK_ID'
  | 'DUPLICATE_CELL'
  | 'INVALID_PATTERN'
  | 'PATTERN_COUNT_MISMATCH'
  | 'COUNT_NOT_MULTIPLE_OF_THREE'
  | 'INVALID_DURATION';

export interface LevelIssue {
  readonly code: LevelIssueCode;
  readonly message: string;
}

export interface LevelValidationResult {
  readonly id: string;
  readonly ok: boolean;
  readonly issues: readonly LevelIssue[];
  readonly metrics: {
    readonly blockCount: number;
    readonly patternCount: number;
    readonly layers: number;
    readonly occludedCount: number;
    readonly occlusionRatio: number;
    readonly estimatedSeconds: number;
    readonly maxStack: number;
  };
}

export interface BatchValidationResult {
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly results: readonly LevelValidationResult[];
}
