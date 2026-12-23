/**
 * 网格几何工具：索引与行列互转、四邻域计算。
 * 只做纯计算，不包含任何平台/引擎依赖。
 */
import type { CellIndex } from './types';

/** 上下左右四个方向的 [dr, dc] */
export const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export function cellIndex(cols: number, row: number, col: number): CellIndex {
  return row * cols + col;
}

export function cellRow(index: CellIndex, cols: number): number {
  return Math.floor(index / cols);
}

export function cellCol(index: CellIndex, cols: number): number {
  return index % cols;
}

export function isInside(rows: number, cols: number, row: number, col: number): boolean {
  return row >= 0 && row < rows && col >= 0 && col < cols;
}

/** 返回索引的四邻域（已过滤越界） */
export function neighborsOf(index: CellIndex, rows: number, cols: number): CellIndex[] {
  const row = cellRow(index, cols);
  const col = cellCol(index, cols);
  const result: CellIndex[] = [];
  for (const [dr, dc] of DIRECTIONS) {
    const nr = row + dr;
    const nc = col + dc;
    if (isInside(rows, cols, nr, nc)) {
      result.push(cellIndex(cols, nr, nc));
    }
  }
  return result;
}

/** 两个单元格的行列距离之和（曼哈顿距离） */
export function manhattanDistance(a: CellIndex, b: CellIndex, cols: number): number {
  return Math.abs(cellRow(a, cols) - cellRow(b, cols)) + Math.abs(cellCol(a, cols) - cellCol(b, cols));
}
