/**
 * core 层统一出口。
 *
 * 约束（M1 起长期有效）：
 * - 只允许标准 TypeScript，不得 import 'cc'、'wx' 或任何平台/引擎 API；
 * - 不得访问全局 wx、document、window；
 * - 必须能在 Node 中直接 import 并单测（tests/core-boundary.test.ts 会扫描本目录）。
 */
export type {
  BatchValidationResult,
  CellIndex,
  GeneratedLevel,
  LevelConfig,
  LevelIssue,
  LevelIssueCode,
  LevelValidationResult,
  ReplayResult,
  SolveResult,
} from './level/types';

export { cellCol, cellIndex, cellRow, DIRECTIONS, isInside, manhattanDistance, neighborsOf } from './level/geometry';
export { createRng } from './level/rng';
export type { Rng } from './level/rng';
export { generateLevel, placeholderOptionsFor } from './level/generator';
export type { GenerateLevelOptions } from './level/generator';
export { replayPath, solveLevel } from './level/solver';
export { validateLevel, validateLevels } from './level/validator';
