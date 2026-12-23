/**
 * 关卡数据结构（v1）。
 *
 * 该文件属于 core 层：只使用标准 TypeScript，禁止 import 'cc' / 'wx'，
 * 以便在 Node 中直接单测，并被 tools/level-checker 复用。
 *
 * M1 采用「网格寻路」作为占位玩法模型：
 * - 玩家从 start 出发，每步上下左右移动一格，不可穿过 walls；
 * - 在 moveLimit 步内到达 goal 即通关；
 * - 生成器先逆向造出一条可行路径再撒墙，保证关卡有解；
 * - 求解器只依赖本文件的关卡数据做 BFS，独立正向重放验证。
 */

/** 单元格索引：row * cols + col */
export type CellIndex = number;

/** 关卡配置。40 关占位数据见 configs/levels/level-XXX.json */
export interface LevelConfig {
  /** 数据结构版本，后续不兼容变更时递增 */
  readonly schemaVersion: 1;
  /** 关卡唯一 ID，例如 L001 */
  readonly id: string;
  /** 展示名称 */
  readonly name: string;
  /** 行数 */
  readonly rows: number;
  /** 列数 */
  readonly cols: number;
  /** 起点单元格索引 */
  readonly start: CellIndex;
  /** 终点单元格索引 */
  readonly goal: CellIndex;
  /** 墙体单元格索引列表（不可通行） */
  readonly walls: readonly CellIndex[];
  /** 最大允许步数 */
  readonly moveLimit: number;
  /** 生成种子，供复现与调试 */
  readonly seed: number;
}

/** 生成器输出：在关卡配置之外附带逆向造出的参考解（不写入配置文件） */
export interface GeneratedLevel extends LevelConfig {
  readonly solution: readonly CellIndex[];
}

/** 求解结果 */
export interface SolveResult {
  readonly solved: boolean;
  /** 最短步数；不可达时为 -1 */
  readonly moves: number;
  /** 最短路径（含起终点）；不可达时为空数组 */
  readonly path: readonly CellIndex[];
}

/** 参考解重放结果 */
export interface ReplayResult {
  readonly valid: boolean;
  readonly moves: number;
  readonly errors: readonly string[];
}

/** 关卡校验问题码 */
export type LevelIssueCode =
  | 'INVALID_SCHEMA_VERSION'
  | 'INVALID_SIZE'
  | 'INVALID_START'
  | 'INVALID_GOAL'
  | 'INVALID_WALL'
  | 'START_ON_WALL'
  | 'GOAL_ON_WALL'
  | 'DUPLICATE_WALL'
  | 'INVALID_MOVE_LIMIT'
  | 'UNREACHABLE_GOAL'
  | 'MOVE_LIMIT_TOO_LOW';

export interface LevelIssue {
  readonly code: LevelIssueCode;
  readonly message: string;
}

/** 单个关卡的校验结果 */
export interface LevelValidationResult {
  readonly id: string;
  readonly ok: boolean;
  readonly issues: readonly LevelIssue[];
  readonly metrics: {
    readonly rows: number;
    readonly cols: number;
    readonly wallCount: number;
    readonly moveLimit: number;
    readonly manhattanDistance: number;
    /** 求解器算出的最短步数；结构非法或不可达时为 -1 */
    readonly shortestMoves: number;
  };
}

/** 批量校验汇总 */
export interface BatchValidationResult {
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly results: readonly LevelValidationResult[];
}
