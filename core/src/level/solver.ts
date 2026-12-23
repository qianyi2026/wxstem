/**
 * 独立求解器（正向重放）。
 *
 * 刻意不引用 generator.ts，只读取 LevelConfig 做标准 BFS：
 * 生成器声称「有解」之后，由这里从关卡数据本身重新算一遍最短路径，
 * 防止生成逻辑与校验逻辑共用同一份推导而出现「自证」。
 */
import { manhattanDistance, neighborsOf } from './geometry';
import type { CellIndex, LevelConfig, ReplayResult, SolveResult } from './types';

/** BFS 求最短通关路径 */
export function solveLevel(level: LevelConfig): SolveResult {
  const { rows, cols, start, goal } = level;
  if (!isUsable(level)) {
    return { solved: false, moves: -1, path: [] };
  }
  if (start === goal) {
    return { solved: true, moves: 0, path: [start] };
  }

  const walls = new Set<CellIndex>(level.walls);
  if (walls.has(start) || walls.has(goal)) {
    return { solved: false, moves: -1, path: [] };
  }

  const total = rows * cols;
  const parent = new Int32Array(total).fill(-1);
  parent[start] = start;
  const queue: CellIndex[] = [start];

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head] as CellIndex;
    if (current === goal) {
      break;
    }
    for (const next of neighborsOf(current, rows, cols)) {
      if (parent[next] !== -1 || walls.has(next)) {
        continue;
      }
      parent[next] = current;
      queue.push(next);
    }
  }

  if (parent[goal] === -1) {
    return { solved: false, moves: -1, path: [] };
  }

  const path: CellIndex[] = [];
  let cursor = goal;
  while (cursor !== start) {
    path.push(cursor);
    cursor = parent[cursor] as CellIndex;
  }
  path.push(start);
  path.reverse();

  return { solved: true, moves: path.length - 1, path };
}

/**
 * 重放一条给定路径，校验它是否是该关卡的合法通关路线。
 * 用于验证生成器产出的参考解，不参与最短路径计算。
 */
export function replayPath(level: LevelConfig, path: readonly CellIndex[]): ReplayResult {
  const errors: string[] = [];
  if (path.length === 0) {
    return { valid: false, moves: 0, errors: ['路径为空'] };
  }
  const walls = new Set<CellIndex>(level.walls);

  if (path[0] !== level.start) {
    errors.push(`路径起点 ${path[0]} 与关卡起点 ${level.start} 不一致`);
  }
  if (path[path.length - 1] !== level.goal) {
    errors.push(`路径终点 ${path[path.length - 1]} 与关卡终点 ${level.goal} 不一致`);
  }

  for (let i = 0; i < path.length; i += 1) {
    const cell = path[i] as CellIndex;
    if (cell < 0 || cell >= level.rows * level.cols) {
      errors.push(`第 ${i} 步索引 ${cell} 越界`);
      continue;
    }
    if (walls.has(cell)) {
      errors.push(`第 ${i} 步落在墙体 ${cell}`);
    }
    if (i > 0) {
      const prev = path[i - 1] as CellIndex;
      if (manhattanDistance(prev, cell, level.cols) !== 1) {
        errors.push(`第 ${i - 1} -> ${i} 步不是相邻移动（${prev} -> ${cell}）`);
      }
    }
  }

  const moves = path.length - 1;
  if (moves > level.moveLimit) {
    errors.push(`路径步数 ${moves} 超过步数上限 ${level.moveLimit}`);
  }

  return { valid: errors.length === 0, moves, errors };
}

function isUsable(level: LevelConfig): boolean {
  const { rows, cols, start, goal } = level;
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows <= 0 || cols <= 0) {
    return false;
  }
  const total = rows * cols;
  return (
    Number.isInteger(start) &&
    Number.isInteger(goal) &&
    start >= 0 &&
    start < total &&
    goal >= 0 &&
    goal < total
  );
}
