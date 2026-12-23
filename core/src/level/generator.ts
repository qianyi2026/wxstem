/**
 * 关卡生成器（分层堆叠 + 三消）。
 *
 * 生成保证：
 * - 每种图案的数量都是 3 的倍数，按附录 A「均分、余数从第 1 种开始每种补 3 个」分配；
 * - 高层方块只落在低层已有方块的正上方，视觉上是真实堆叠；
 * - 提供 occlusionRatio 时，按「占用格 / 方块数」精确控制遮挡率（附录 A 逐关对账）；
 * - guaranteeFirstMatch 时保证当前可点击方块中存在 3 个同图案（第 1 关与爽关）。
 */
import type { BlockDef, LevelConfig } from './schema';
import type { CellPos } from './types';
import { LEVEL_SPECS } from './catalog';
import { createRng } from './rng';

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
  /** 目标遮挡率（0~0.99）：被遮挡方块数 / 方块总数 */
  readonly occlusionRatio?: number;
  /** 起手保证连消：可点击方块中存在 3 个同图案 */
  readonly guaranteeFirstMatch?: boolean;
}

const MIN_PATTERNS = 4;
const MAX_PATTERNS = 9;
const MAX_BLOCKS = 96;
const SECONDS_PER_BLOCK = 1.25;

export function generateLevel(options: GenerateLevelOptions): LevelConfig {
  const layers = options.layers ?? 2;
  const patternCount = options.patternCount ?? 4;
  const blockCount = options.blockCount ?? 48;
  const cols = options.cols ?? 6;

  assertInt('cols', cols, 3, 10);
  assertInt('layers', layers, 1, 4);
  assertInt('patternCount', patternCount, MIN_PATTERNS, MAX_PATTERNS);
  assertInt('blockCount', blockCount, 3, MAX_BLOCKS);
  if (blockCount % 3 !== 0) {
    throw new Error(`blockCount 必须是 3 的倍数，收到 ${blockCount}`);
  }

  const occupied =
    options.occlusionRatio === undefined
      ? undefined
      : Math.max(1, Math.min(blockCount, Math.round(blockCount * (1 - clampRatio(options.occlusionRatio)))));
  const rows = options.rows ?? (occupied === undefined ? 6 : Math.max(6, Math.min(10, Math.ceil(occupied / cols))));
  assertInt('rows', rows, 3, 10);
  if (blockCount > rows * cols * layers) {
    throw new Error(`blockCount=${blockCount} 超出 ${rows}x${cols}x${layers} 的容量`);
  }
  if (occupied !== undefined && occupied > rows * cols) {
    throw new Error(`occupied=${occupied} 超出 ${rows}x${cols} 的容量`);
  }

  const rng = createRng(options.seed);
  const positions = buildPositions(rows, cols, layers, blockCount, rng, occupied);
  const patterns = buildPatternPool(blockCount, patternCount, rng);

  const blocks: BlockDef[] = positions.map((pos, index) => ({
    id: `${options.id ?? 'L' + String(options.seed)}-B${String(index + 1).padStart(3, '0')}`,
    layer: pos.layer,
    row: pos.row,
    col: pos.col,
    pattern: patterns[index] as number,
  }));

  if (options.guaranteeFirstMatch) {
    ensureFirstMatch(blocks, patternCount);
  }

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
 * 第 index 关参数（以附录 A 为唯一口径）：
 * 方块数、图案种类、遮挡率、层数逐关取自 LEVEL_SPECS；
 * 第 1 关与每 5 关的爽关额外保证起手连消。
 */
export function placeholderOptionsFor(index: number): GenerateLevelOptions {
  if (!Number.isInteger(index) || index < 1) {
    throw new Error(`关卡序号需为 >= 1 的整数，收到 ${index}`);
  }
  const spec = LEVEL_SPECS[index - 1];
  if (!spec) {
    throw new Error(`关卡序号超出附录 A 范围（1~${LEVEL_SPECS.length}），收到 ${index}`);
  }
  return {
    seed: 20260201 + index * 7919,
    id: `L${String(index).padStart(3, '0')}`,
    name: `第 ${index} 关`,
    layers: spec.layers,
    patternCount: spec.patterns,
    blockCount: spec.blocks,
    occlusionRatio: spec.occlusion / 100,
    guaranteeFirstMatch: index === 1 || index % 5 === 0,
  };
}

function buildPositions(
  rows: number,
  cols: number,
  layers: number,
  blockCount: number,
  rng: ReturnType<typeof createRng>,
  occupied?: number,
): CellPos[] {
  if (occupied === undefined) {
    return buildPositionsLegacy(rows, cols, layers, blockCount, rng);
  }

  const base = rng
    .shuffle(allCells(rows, cols, 0))
    .slice(0, occupied)
    .map((pos) => ({ layer: 0, row: pos.row, col: pos.col }));
  const positions: CellPos[] = [...base];
  let previous: CellPos[] = base;
  let placed = base.length;

  for (let layer = 1; layer < layers && placed < blockCount; layer += 1) {
    const layersLeft = layers - layer;
    const need = blockCount - placed;
    const take = Math.min(previous.length, Math.ceil(need / layersLeft));
    const chosen = rng
      .shuffle(previous)
      .slice(0, take)
      .map((pos) => ({ layer, row: pos.row, col: pos.col }));
    positions.push(...chosen);
    previous = chosen;
    placed += chosen.length;
  }

  if (placed < blockCount) {
    throw new Error(`层数不足：只放下了 ${placed}/${blockCount} 个方块`);
  }
  return positions;
}

function buildPositionsLegacy(
  rows: number,
  cols: number,
  layers: number,
  blockCount: number,
  rng: ReturnType<typeof createRng>,
): CellPos[] {
  const positions: CellPos[] = [];
  let previous: CellPos[] = [];
  let placed = 0;

  for (let layer = 0; layer < layers && placed < blockCount; layer += 1) {
    const base: CellPos[] = layer === 0 ? allCells(rows, cols, 0) : previous;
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

/** 图案均分：总三连数按 K 均分，余数从第 1 种图案开始每种补 3 个 */
function buildPatternPool(blockCount: number, patternCount: number, rng: ReturnType<typeof createRng>): number[] {
  const triples = blockCount / 3;
  const baseTriples = Math.floor(triples / patternCount);
  const remainder = triples % patternCount;
  const pool: number[] = [];
  for (let pattern = 1; pattern <= patternCount; pattern += 1) {
    const count = (baseTriples + (pattern <= remainder ? 1 : 0)) * 3;
    for (let i = 0; i < count; i += 1) {
      pool.push(pattern);
    }
  }
  return rng.shuffle(pool);
}

/**
 * 起手必成一消：把 3 个可点击方块与 3 个非可点击的同图案方块互换图案，
 * 保证图案总数不变，同时前三次点击必成一次三消。
 */
function ensureFirstMatch(blocks: BlockDef[], patternCount: number): void {
  const topByCell = new Map<string, number>();
  blocks.forEach((block, index) => {
    const key = `${block.row}:${block.col}`;
    const current = topByCell.get(key);
    if (current === undefined || block.layer > (blocks[current] as BlockDef).layer) {
      topByCell.set(key, index);
    }
  });
  const topIndices = [...topByCell.values()];
  const topSet = new Set(topIndices);

  const topCounts = new Map<number, number>();
  for (const index of topIndices) {
    const pattern = (blocks[index] as BlockDef).pattern;
    topCounts.set(pattern, (topCounts.get(pattern) ?? 0) + 1);
  }
  for (const count of topCounts.values()) {
    if (count >= 3) {
      return;
    }
  }

  for (let pattern = 1; pattern <= patternCount; pattern += 1) {
    const outside = blocks
      .map((block, index) => ({ block, index }))
      .filter((entry) => entry.block.pattern === pattern && !topSet.has(entry.index))
      .slice(0, 3)
      .map((entry) => entry.index);
    if (outside.length < 3) {
      continue;
    }
    const picks = topIndices.filter((index) => (blocks[index] as BlockDef).pattern !== pattern).slice(0, 3);
    while (picks.length < 3) {
      const candidate = topIndices.find((index) => !picks.includes(index));
      if (candidate === undefined) {
        break;
      }
      picks.push(candidate);
    }
    if (picks.length < 3) {
      return;
    }
    picks.forEach((topIndex, order) => {
      const outsideIndex = outside[order] as number;
      const topBlock = blocks[topIndex] as { pattern: number };
      const outsideBlock = blocks[outsideIndex] as { pattern: number };
      const swap = topBlock.pattern;
      topBlock.pattern = outsideBlock.pattern;
      outsideBlock.pattern = swap;
    });
    return;
  }
}

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(0.98, Math.max(0, value));
}

function assertInt(label: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} 需为 ${min} ~ ${max} 的整数，收到 ${value}`);
  }
}
