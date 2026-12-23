/**
 * 关卡校验器：结构检查 + 独立求解器可达性检查。
 * CLI 与单元测试共用这一份判定口径。
 */
import { manhattanDistance } from './geometry';
import { solveLevel } from './solver';
import type {
  BatchValidationResult,
  CellIndex,
  LevelConfig,
  LevelIssue,
  LevelValidationResult,
} from './types';

const MIN_SIZE = 3;
const MAX_SIZE = 20;
const MAX_MOVE_LIMIT = 1000;

export function validateLevel(level: LevelConfig): LevelValidationResult {
  const issues: LevelIssue[] = [];
  const rows = level.rows;
  const cols = level.cols;
  const sizeOk =
    Number.isInteger(rows) &&
    Number.isInteger(cols) &&
    rows >= MIN_SIZE &&
    rows <= MAX_SIZE &&
    cols >= MIN_SIZE &&
    cols <= MAX_SIZE;
  const total = sizeOk ? rows * cols : 0;

  if (level.schemaVersion !== 1) {
    issues.push({
      code: 'INVALID_SCHEMA_VERSION',
      message: `schemaVersion 应为 1，实际为 ${String(level.schemaVersion)}`,
    });
  }
  if (!sizeOk) {
    issues.push({
      code: 'INVALID_SIZE',
      message: `rows/cols 需为 ${MIN_SIZE} ~ ${MAX_SIZE} 的整数，实际为 ${String(rows)} x ${String(cols)}`,
    });
  }

  const startOk = sizeOk && isCell(level.start, total);
  const goalOk = sizeOk && isCell(level.goal, total);
  if (!startOk) {
    issues.push({ code: 'INVALID_START', message: `起点索引非法：${String(level.start)}` });
  }
  if (!goalOk) {
    issues.push({ code: 'INVALID_GOAL', message: `终点索引非法：${String(level.goal)}` });
  }
  if (startOk && goalOk && level.start === level.goal) {
    issues.push({ code: 'INVALID_START', message: '起点与终点不能是同一格' });
  }

  const wallCheck = checkWalls(level.walls, total);
  issues.push(...wallCheck.issues);

  if (startOk && wallCheck.set.has(level.start)) {
    issues.push({ code: 'START_ON_WALL', message: `起点 ${level.start} 不能是墙体` });
  }
  if (goalOk && wallCheck.set.has(level.goal)) {
    issues.push({ code: 'GOAL_ON_WALL', message: `终点 ${level.goal} 不能是墙体` });
  }

  if (!Number.isInteger(level.moveLimit) || level.moveLimit < 1 || level.moveLimit > MAX_MOVE_LIMIT) {
    issues.push({
      code: 'INVALID_MOVE_LIMIT',
      message: `moveLimit 需为 1 ~ ${MAX_MOVE_LIMIT} 的整数，实际为 ${String(level.moveLimit)}`,
    });
  }

  let shortestMoves = -1;
  const structuralOk = issues.length === 0;
  if (structuralOk) {
    const solved = solveLevel(level);
    shortestMoves = solved.moves;
    if (!solved.solved) {
      issues.push({ code: 'UNREACHABLE_GOAL', message: '求解器无法从起点到达终点（关卡无解）' });
    } else if (solved.moves > level.moveLimit) {
      issues.push({
        code: 'MOVE_LIMIT_TOO_LOW',
        message: `最短需要 ${solved.moves} 步，超过 moveLimit=${level.moveLimit}`,
      });
    }
  }

  return {
    id: String(level.id ?? '(unknown)'),
    ok: issues.length === 0,
    issues,
    metrics: {
      rows: Number.isFinite(rows) ? rows : 0,
      cols: Number.isFinite(cols) ? cols : 0,
      wallCount: Array.isArray(level.walls) ? level.walls.length : 0,
      moveLimit: Number.isFinite(level.moveLimit) ? level.moveLimit : 0,
      manhattanDistance: startOk && goalOk ? manhattanDistance(level.start, level.goal, cols) : -1,
      shortestMoves,
    },
  };
}

export function validateLevels(levels: readonly LevelConfig[]): BatchValidationResult {
  const results = levels.map((level) => validateLevel(level));
  const passed = results.filter((result) => result.ok).length;
  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    results,
  };
}

function isCell(value: unknown, total: number): value is CellIndex {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < total;
}

function checkWalls(
  walls: readonly CellIndex[],
  total: number,
): { issues: LevelIssue[]; set: Set<CellIndex> } {
  const issues: LevelIssue[] = [];
  const set = new Set<CellIndex>();
  if (!Array.isArray(walls)) {
    issues.push({ code: 'INVALID_WALL', message: 'walls 必须是数组' });
    return { issues, set };
  }
  for (const wall of walls) {
    if (!isCell(wall, total)) {
      issues.push({ code: 'INVALID_WALL', message: `墙体索引非法：${String(wall)}` });
      continue;
    }
    if (set.has(wall)) {
      issues.push({ code: 'DUPLICATE_WALL', message: `墙体索引重复：${wall}` });
      continue;
    }
    set.add(wall);
  }
  return { issues, set };
}
