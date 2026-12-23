/**
 * 关卡校验器（M2 堆叠三消模型）。
 * 只做结构与可通关性必要条件检查；实际可玩性由单测中的模拟对局覆盖。
 */
import type { BatchValidationResult, LevelConfig, LevelIssue, LevelValidationResult } from './types';

const MIN_SIZE = 3;
const MAX_SIZE = 10;
const MAX_LAYERS = 4;
const MAX_BLOCKS = 96;
const MIN_PATTERNS = 4;
const MAX_PATTERNS = 9;

export function validateLevel(level: LevelConfig): LevelValidationResult {
  const issues: LevelIssue[] = [];
  const rows = level.rows;
  const cols = level.cols;
  const layers = level.layers;

  if (level.schemaVersion !== 2) {
    issues.push({ code: 'INVALID_SCHEMA_VERSION', message: `schemaVersion 应为 2，实际为 ${String(level.schemaVersion)}` });
  }

  const sizeOk =
    isIntIn(rows, MIN_SIZE, MAX_SIZE) &&
    isIntIn(cols, MIN_SIZE, MAX_SIZE) &&
    isIntIn(layers, 1, MAX_LAYERS);
  if (!sizeOk) {
    issues.push({
      code: 'INVALID_SIZE',
      message: `rows/cols 需为 ${MIN_SIZE}~${MAX_SIZE}，layers 需为 1~${MAX_LAYERS}，实际 ${String(rows)}x${String(cols)}x${String(layers)}`,
    });
  }

  const blocks = Array.isArray(level.blocks) ? level.blocks : [];
  if (blocks.length === 0) {
    issues.push({ code: 'NO_BLOCKS', message: '关卡没有方块' });
  }
  if (blocks.length > MAX_BLOCKS) {
    issues.push({ code: 'TOO_MANY_BLOCKS', message: `方块数 ${blocks.length} 超过上限 ${MAX_BLOCKS}` });
  }

  const patternCount = level.patternCount;
  const patternCountOk = isIntIn(patternCount, MIN_PATTERNS, MAX_PATTERNS);
  if (!patternCountOk) {
    issues.push({
      code: 'INVALID_PATTERN',
      message: `patternCount 需为 ${MIN_PATTERNS}~${MAX_PATTERNS}，实际 ${String(patternCount)}`,
    });
  }

  const ids = new Set<string>();
  const cells = new Set<string>();
  const patternCounts = new Map<number, number>();
  const stackByCell = new Map<string, number>();

  for (const block of blocks) {
    if (!block || typeof block.id !== 'string' || block.id.length === 0) {
      issues.push({ code: 'INVALID_BLOCK', message: '方块缺少有效 id' });
      continue;
    }
    if (ids.has(block.id)) {
      issues.push({ code: 'DUPLICATE_BLOCK_ID', message: `方块 id 重复：${block.id}` });
    }
    ids.add(block.id);

    const cellOk =
      sizeOk &&
      isIntIn(block.layer, 0, layers - 1) &&
      isIntIn(block.row, 0, rows - 1) &&
      isIntIn(block.col, 0, cols - 1);
    if (!cellOk) {
      issues.push({
        code: 'INVALID_BLOCK',
        message: `方块 ${block.id} 坐标非法：layer=${String(block.layer)} row=${String(block.row)} col=${String(block.col)}`,
      });
      continue;
    }

    const cellKey = `${block.layer}:${block.row}:${block.col}`;
    if (cells.has(cellKey)) {
      issues.push({ code: 'DUPLICATE_CELL', message: `同一格重复放置方块：${cellKey}` });
    }
    cells.add(cellKey);

    const cell2d = `${block.row}:${block.col}`;
    stackByCell.set(cell2d, (stackByCell.get(cell2d) ?? 0) + 1);

    if (!isIntIn(block.pattern, 1, patternCount)) {
      issues.push({
        code: 'INVALID_PATTERN',
        message: `方块 ${block.id} 图案 ${String(block.pattern)} 超出 1~${String(patternCount)}`,
      });
    } else {
      patternCounts.set(block.pattern, (patternCounts.get(block.pattern) ?? 0) + 1);
    }
  }

  if (patternCountOk) {
    if (patternCounts.size !== patternCount) {
      issues.push({
        code: 'PATTERN_COUNT_MISMATCH',
        message: `实际使用 ${patternCounts.size} 种图案，与 patternCount=${patternCount} 不一致`,
      });
    }
    for (const [pattern, count] of patternCounts) {
      if (count % 3 !== 0) {
        issues.push({
          code: 'COUNT_NOT_MULTIPLE_OF_THREE',
          message: `图案 ${pattern} 数量 ${count} 不是 3 的倍数`,
        });
      }
    }
  }

  if (!isIntIn(level.estimatedSeconds, 60, 120)) {
    issues.push({
      code: 'INVALID_DURATION',
      message: `estimatedSeconds 需为 60~120，实际 ${String(level.estimatedSeconds)}`,
    });
  }

  const occupiedCells = stackByCell.size;
  const occludedCount = Math.max(0, blocks.length - occupiedCells);
  const maxStack = [...stackByCell.values()].reduce((max, value) => Math.max(max, value), 0);

  return {
    id: String(level.id ?? '(unknown)'),
    ok: issues.length === 0,
    issues,
    metrics: {
      blockCount: blocks.length,
      patternCount: patternCounts.size,
      layers: Number.isFinite(layers) ? layers : 0,
      occludedCount,
      occlusionRatio: blocks.length === 0 ? 0 : Math.round((occludedCount / blocks.length) * 1000) / 1000,
      estimatedSeconds: Number.isFinite(level.estimatedSeconds) ? level.estimatedSeconds : 0,
      maxStack,
    },
  };
}

export function validateLevels(levels: readonly LevelConfig[]): BatchValidationResult {
  const results = levels.map((level) => validateLevel(level));
  const passed = results.filter((result) => result.ok).length;
  return { total: results.length, passed, failed: results.length - passed, results };
}

function isIntIn(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}
