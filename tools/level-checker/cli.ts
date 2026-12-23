/**
 * 关卡校验 CLI（M1 骨架，已可跑通）。
 *
 * 校验思路：
 *   1) 生成阶段：逆向造出可行路径 -> 撒墙 -> 得到「必然有解」的关卡；
 *   2) 校验阶段：独立求解器只读关卡 JSON 做 BFS 正向重放，确认最短步数 <= moveLimit；
 *   3) 参考解另用 replayPath 逐步校验，防止生成参数漂移。
 *
 * 用法：
 *   npm run levels:check
 *   npm run levels:gen
 *   node --experimental-strip-types --import ./tools/ts/register.mjs \
 *     tools/level-checker/cli.ts check --levels configs/levels [--json]
 *   node ... tools/level-checker/cli.ts generate --out configs/levels --count 40 [--start 1]
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import {
  generateLevel,
  placeholderOptionsFor,
  replayPath,
  validateLevel,
  validateLevels,
} from '../../core/src/index';
import type { LevelConfig } from '../../core/src/index';

interface CheckOptions {
  readonly levels: string;
  readonly json: boolean;
}

interface GenerateOptions {
  readonly out: string;
  readonly count: number;
  readonly start: number;
}

const USAGE = `wxstem 关卡校验工具

用法：
  cli.ts check    --levels <目录> [--json]
  cli.ts generate --out <目录> [--count 40] [--start 1]
  cli.ts help

示例：
  npm run levels:check
  npm run levels:gen
`;

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const command = argv[0];
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    console.log(USAGE);
    return;
  }
  if (command === 'check') {
    await runCheck(parseCheckOptions(argv.slice(1)));
    return;
  }
  if (command === 'generate') {
    await runGenerate(parseGenerateOptions(argv.slice(1)));
    return;
  }
  throw new Error(`未知命令：${command}\n\n${USAGE}`);
}

async function runCheck(options: CheckOptions): Promise<void> {
  const dir = path.resolve(process.cwd(), options.levels);
  const files = (await readdir(dir)).filter((file) => file.endsWith('.json')).sort();
  if (files.length === 0) {
    throw new Error(`目录中没有关卡 JSON：${dir}`);
  }

  const levels: LevelConfig[] = [];
  const loadErrors: string[] = [];
  for (const file of files) {
    const full = path.join(dir, file);
    try {
      const parsed: unknown = JSON.parse(await readFile(full, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        loadErrors.push(`${file}：顶层必须是对象`);
        continue;
      }
      levels.push(parsed as LevelConfig);
    } catch (error) {
      loadErrors.push(`${file}：JSON 解析失败（${error instanceof Error ? error.message : String(error)}）`);
    }
  }

  const batch = validateLevels(levels);
  const duplicateIds = findDuplicates(levels.map((level) => String(level.id)));

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          total: batch.total,
          passed: batch.passed,
          failed: batch.failed,
          loadErrors,
          duplicateIds,
          results: batch.results,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`关卡目录：${dir}`);
    for (const result of batch.results) {
      const { metrics } = result;
      const head = `[${result.ok ? 'PASS' : 'FAIL'}] ${result.id} ${metrics.rows}x${metrics.cols} 墙 ${metrics.wallCount} 步 ${metrics.shortestMoves}/${metrics.moveLimit}`;
      if (result.ok) {
        console.log(head);
      } else {
        console.error(head);
        for (const issue of result.issues) {
          console.error(`       - ${issue.code}: ${issue.message}`);
        }
      }
    }
    for (const error of loadErrors) {
      console.error(`[FAIL] 读取失败 ${error}`);
    }
    for (const id of duplicateIds) {
      console.error(`[FAIL] 关卡 ID 重复：${id}`);
    }
    console.log(`汇总：${batch.passed}/${batch.total} 通过，加载失败 ${loadErrors.length} 个`);
  }

  if (batch.failed > 0 || loadErrors.length > 0 || duplicateIds.length > 0) {
    process.exitCode = 1;
  }
}

async function runGenerate(options: GenerateOptions): Promise<void> {
  const outDir = path.resolve(process.cwd(), options.out);
  await mkdir(outDir, { recursive: true });

  const last = options.start + options.count - 1;
  let generated = 0;
  for (let index = options.start; index <= last; index += 1) {
    const level = generateLevel(placeholderOptionsFor(index));
    const replay = replayPath(level, level.solution);
    const validation = validateLevel(level);
    if (!replay.valid || !validation.ok) {
      const details = [...replay.errors, ...validation.issues.map((issue) => `${issue.code}: ${issue.message}`)];
      throw new Error(`第 ${index} 关自检失败：\n${details.join('\n')}`);
    }

    const { solution: _solution, ...config } = level;
    const file = path.join(outDir, `level-${String(index).padStart(3, '0')}.json`);
    await writeFile(file, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
    generated += 1;
    console.log(
      `[GEN] ${level.id} ${level.rows}x${level.cols} 墙 ${level.walls.length} 参考解 ${level.solution.length - 1} 步 上限 ${level.moveLimit}`,
    );
  }
  console.log(`已生成 ${generated} 关 -> ${outDir}`);
}

function parseCheckOptions(argv: readonly string[]): CheckOptions {
  let levels = 'configs/levels';
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--levels') {
      levels = requireValue(argv, (i += 1), '--levels');
    } else if (arg === '--json') {
      json = true;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return { levels, json };
}

function parseGenerateOptions(argv: readonly string[]): GenerateOptions {
  let out = 'configs/levels';
  let count = 40;
  let start = 1;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') {
      out = requireValue(argv, (i += 1), '--out');
    } else if (arg === '--count') {
      count = parsePositiveInt(requireValue(argv, (i += 1), '--count'), '--count');
    } else if (arg === '--start') {
      start = parsePositiveInt(requireValue(argv, (i += 1), '--start'), '--start');
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (count < 1) {
    throw new Error('--count 需 >= 1');
  }
  return { out, count, start };
}

function requireValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index];
  if (!value || value.startsWith('--')) {
    throw new Error(`${flag} 缺少取值`);
  }
  return value;
}

function parsePositiveInt(raw: string, flag: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${flag} 需为 >= 1 的整数，收到 ${raw}`);
  }
  return value;
}

function findDuplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      duplicates.add(id);
    }
    seen.add(id);
  }
  return [...duplicates];
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
