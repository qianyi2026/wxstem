/**
 * 关卡生成器（逆向生成，保证有解）。
 *
 * 思路：
 * 1. 先在空网格上随机走出一条 start -> goal 的单调路径（只朝终点方向移动）；
 * 2. 只在这条路径之外的格子随机撒墙，路径本身始终保留；
 * 3. moveLimit = 路径步数 + 少量余量。
 * 因此「解一定存在」由构造过程保证，而不是由求解器事后贴标签。
 *
 * 注意：参考解只存在于生成结果 GeneratedLevel.solution 中，
 * 写入 configs/levels 时会剥离，玩家侧看不到答案。
 */
import { cellIndex } from './geometry';
import { createRng } from './rng';
import type { CellIndex, GeneratedLevel } from './types';

export interface GenerateLevelOptions {
  /** 随机种子，同 seed 输出完全一致 */
  readonly seed: number;
  readonly id?: string;
  readonly name?: string;
  readonly rows?: number;
  readonly cols?: number;
  /** 路径之外格子的撒墙概率，0 ~ 0.6 */
  readonly wallDensity?: number;
  /** moveLimit 相对参考解步数的余量，0 ~ 10 */
  readonly moveSlack?: number;
}

const MIN_SIZE = 3;
const MAX_SIZE = 20;

export function generateLevel(options: GenerateLevelOptions): GeneratedLevel {
  const rows = options.rows ?? 6;
  const cols = options.cols ?? 5;
  const wallDensity = options.wallDensity ?? 0.15;
  const moveSlack = options.moveSlack ?? 2;

  assertSize('rows', rows);
  assertSize('cols', cols);
  if (wallDensity < 0 || wallDensity > 0.6) {
    throw new Error(`wallDensity 需在 0 ~ 0.6 之间，收到 ${wallDensity}`);
  }
  if (moveSlack < 0 || moveSlack > 10) {
    throw new Error(`moveSlack 需在 0 ~ 10 之间，收到 ${moveSlack}`);
  }

  const rng = createRng(options.seed);
  // 起点固定在顶行、终点固定在底行，列随机，保证两点不同
  const start = cellIndex(cols, 0, rng.int(cols));
  const goal = cellIndex(cols, rows - 1, rng.int(cols));

  const solution = carvePath(start, goal, cols, options.seed);
  const onPath = new Set<CellIndex>(solution);

  const walls: CellIndex[] = [];
  for (let index = 0; index < rows * cols; index += 1) {
    if (onPath.has(index) || index === start || index === goal) {
      continue;
    }
    if (rng.next() < wallDensity) {
      walls.push(index);
    }
  }

  const level: GeneratedLevel = {
    schemaVersion: 1,
    id: options.id ?? `L${String(options.seed).padStart(3, '0')}`,
    name: options.name ?? `种子 ${options.seed}`,
    rows,
    cols,
    start,
    goal,
    walls,
    moveLimit: solution.length - 1 + moveSlack,
    seed: options.seed,
    solution,
  };
  return level;
}

/**
 * 为第 index 关（从 1 开始）生成占位参数。
 * 前 10 关较小、墙少；随关卡推进逐步变大变密。
 */
export function placeholderOptionsFor(index: number): GenerateLevelOptions {
  if (!Number.isInteger(index) || index < 1) {
    throw new Error(`关卡序号需为 >= 1 的整数，收到 ${index}`);
  }
  const tier = Math.floor((index - 1) / 10); // 0 ~ 3
  return {
    seed: 20260101 + index * 7919,
    id: `L${String(index).padStart(3, '0')}`,
    name: `第 ${index} 关`,
    rows: 6 + tier,
    cols: 5 + tier,
    wallDensity: Math.min(0.12 + (index - 1) * 0.006, 0.3),
    moveSlack: index <= 10 ? 3 : 2,
  };
}

/** 随机走一条从起点到终点的单调路径；每一步都靠近终点，因此不会绕圈 */
function carvePath(start: CellIndex, goal: CellIndex, cols: number, seed: number): CellIndex[] {
  const rng = createRng(seed ^ 0x9e3779b9);
  const goalRow = Math.floor(goal / cols);
  const goalCol = goal % cols;
  const path: CellIndex[] = [start];
  let row = Math.floor(start / cols);
  let col = start % cols;

  while (row !== goalRow || col !== goalCol) {
    const candidates: CellIndex[] = [];
    if (row < goalRow) {
      candidates.push(cellIndex(cols, row + 1, col));
    }
    if (col < goalCol) {
      candidates.push(cellIndex(cols, row, col + 1));
    }
    // 起点在顶行、终点在底行，列方向可能向左也可能向右
    if (col > goalCol) {
      candidates.push(cellIndex(cols, row, col - 1));
    }
    if (row > goalRow) {
      candidates.push(cellIndex(cols, row - 1, col));
    }
    const next = rng.pick(candidates);
    path.push(next);
    row = Math.floor(next / cols);
    col = next % cols;
  }

  return path;
}

function assertSize(label: string, value: number): void {
  if (!Number.isInteger(value) || value < MIN_SIZE || value > MAX_SIZE) {
    throw new Error(`${label} 需为 ${MIN_SIZE} ~ ${MAX_SIZE} 的整数，收到 ${value}`);
  }
}
