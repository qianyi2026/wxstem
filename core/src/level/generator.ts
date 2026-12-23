/**
 * 关卡生成器（分层堆叠 + 三消）。
 *
 * 生成保证：
 * - 每种图案的数量都是 3 的倍数，因此只要不爆槽，棋盘一定能清空；
 * - 高层方块只落在低层已有方块的正上方，视觉上是真实堆叠；
 * - 方块总数 <= 96，设计时长 = blockCount * 1.25 秒（48 ~ 96 块 => 60 ~ 120 秒）。
 */
import type { CellPos } from './types';
import { createRng } from './rng';
import type { BlockDef, LevelConfig } from './schema';

export interface GenerateLevelOptions {
  readonly seed: number;
  readonly id?: string;
  readonly name?: string;
  readonly rows?: number;
  readonly cols?: number;
  readonly layers?: number;
  /** 图案种类 4 ~ 9 */
  readonly patternCount?: number;
  /** 方块总数，必须是 3 的倍数且 <= 96 */
  readonly blockCount?: number;
}

const MIN_PATTERNS = 4;
const MAX_PATTERNS = 9;
const MAX_BLOCKS = 96;
const SECONDS_PER_BLOCK = 1.25;

export function generateLevel(options: GenerateLevelOptions): LevelConfig {
  const rows = options.rows ?? 6;
  const cols = options.cols ?? 6;
  const layers = options.layers ?? 2;
  const patternCount = options.patternCount ?? 4;
  const blockCount = options.blockCount ?? 48;

  assertInt('rows', rows, 3, 10);
  assertInt('cols', cols, 3, 10);
  assertInt('layers', layers, 1, 4);
  assertInt('patternCount', patternCount, MIN_PATTERNS, MAX_PATTERNS);
  assertInt('blockCount', blockCount, 3, MAX_BLOCKS);
  if (blockCount % 3 !== 0) {
    throw new Error(`blockCount 必须是 3 的倍数，收到 ${blockCount}`);
  }
  if (blockCount > rows * cols * layers) {
    throw new Error(`blockCount=${blockCount} 超出 ${rows}x${cols}x${layers} 的容量`);
  }

  const rng = createRng(options.seed);
  const positions = buildPositions(rows, cols, layers, blockCount, rng);
  const patterns = buildPatternPool(blockCount, patternCount, rng);

  const blocks: BlockDef[] = positions.map((pos, index) => ({
    id: `${options.id ?? 'L' + String(options.seed)}-B${String(index + 1).padStart(3, '0')}`,
    layer: pos.layer,
    row: pos.row,
    col: pos.col,
    pattern: patterns[index] as number,
  }));

  return {
    schemaVersion: 2,
    id: options.id ?? `L${String(options.seed).padStart(3, '0')}`,
    name: options.name ?? `种子 ${options.seed}`,
    rows,
    cols,
    layers,
    patternCount,
    blocks,
    estimatedSeconds: Math.round(blockCount * SECONDS_PER_BLOCK),
    seed: options.seed,
  };
}

/**
 * 第 index 关（从 1 开始）占位参数：
 * - K 从 4 逐步升到 9；
 * - 方块数 48 -> 96（每 3 块一档），时长 60 -> 120 秒；
 * - 方块越多需要越多层，遮挡比例随之提升。
 */
export function placeholderOptionsFor(index: number): GenerateLevelOptions {
  if (!Number.isInteger(index) || index < 1) {
    throw new Error(`关卡序号需为 >= 1 的整数，收到 ${index}`);
  }
  const blockCount = 48 + 3 * Math.floor(((index - 1) * 16) / 39);
  return {
    seed: 20260201 + index * 7919,
    id: `L${String(index).padStart(3, '0')}`,
    name: `第 ${index} 关`,
    rows: 6,
    cols: 6,
    layers: blockCount > 72 ? 3 : 2,
    patternCount: Math.min(MAX_PATTERNS, MIN_PATTERNS + Math.floor((index - 1) / 7)),
    blockCount,
  };
}

function buildPositions(rows: number, cols: number, layers: number, blockCount: number, rng: ReturnType<typeof createRng>): CellPos[] {
  const positions: CellPos[] = [];
  let previous: CellPos[] = [];
  let placed = 0;

  for (let layer = 0; layer < layers && placed < blockCount; layer += 1) {
    const base: CellPos[] =
      layer === 0
        ? allCells(rows, cols, 0)
        : previous;
    const need = blockCount - placed;
    const take = Math.min(need, base.length);
    const chosen = rng
      .shuffle(base)
      .slice(0, take)
      .map((pos) => ({ layer, row: pos.row, col: pos.col }));
    positions.push(...chosen);
    previous = chosen;
    placed += take;
  }

  if (placed < blockCount) {
    throw new Error(`层数不足：只放下了 ${placed}/${blockCount} 个方块`);
  }
  return positions;
}

function allCells(rows: number, cols: number, layer: number): CellPos[] {
  const cells: CellPos[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      cells.push({ layer, row, col });
    }
  }
  return cells;
}

function buildPatternPool(blockCount: number, patternCount: number, rng: ReturnType<typeof createRng>): number[] {
  const pool: number[] = [];
  for (let triple = 0; triple < blockCount / 3; triple += 1) {
    const pattern = (triple % patternCount) + 1;
    pool.push(pattern, pattern, pattern);
  }
  return rng.shuffle(pool);
}

function assertInt(label: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} 需为 ${min} ~ ${max} 的整数，收到 ${value}`);
  }
}
