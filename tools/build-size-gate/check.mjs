#!/usr/bin/env node
/**
 * 构建体积门禁骨架。
 *
 * 产物目录：Cocos Creator 构建微信小游戏后的 build/wechatgame。
 * 判定：主包（排除 game.json 中声明的分包目录）<= 预算字节数。
 * 冷启动：脚本无法测量，只能接收真机/开发者工具实测值（--cold-start-ms）做对比；
 *         未提供时明确输出「未验证」，不编造数字。
 *
 * 用法：
 *   npm run size:gate
 *   node tools/build-size-gate/check.mjs --dir build/wechatgame
 *   node tools/build-size-gate/check.mjs --dir build/wechatgame --require --json
 *   node tools/build-size-gate/check.mjs --dir build/wechatgame --cold-start-ms 2800
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const SCRIPT_DIR = import.meta.dirname;
const ROOT = path.resolve(SCRIPT_DIR, '..', '..');
const DEFAULT_BUDGET_FILE = path.join(SCRIPT_DIR, 'budget.json');
const DEFAULT_BUILD_DIR = 'build/wechatgame';
const DEFAULT_MAIN_BUDGET = 2.5 * 1024 * 1024;

const options = parseArgs(process.argv.slice(2));

async function main() {
  const buildDir = path.resolve(process.cwd(), options.dir);
  const budget = await loadBudget(options.budget);
  const mainBudget = options.mainBytes ?? budget.mainPackageBytes ?? DEFAULT_MAIN_BUDGET;

  if (!(await exists(buildDir))) {
    const message =
      `未找到构建产物：${path.relative(ROOT, buildDir) || buildDir}。` +
      '请先用 Cocos Creator 构建微信小游戏（build/wechatgame）。';
    reportMissing(message, budget);
    return;
  }

  const allFiles = await listFiles(buildDir);
  const subpackageRoots = await readSubpackageRoots(buildDir);
  const mainFiles = [];
  const subFiles = [];
  for (const file of allFiles) {
    const normalized = file.rel.split(path.sep).join('/');
    const inSubpackage = subpackageRoots.some(
      (root) => normalized === root || normalized.startsWith(`${root}/`),
    );
    (inSubpackage ? subFiles : mainFiles).push(file);
  }

  const mainBytes = sum(mainFiles);
  const subBytes = sum(subFiles);
  const totalBytes = mainBytes + subBytes;
  const mainOver = mainBytes > mainBudget;
  const coldStart = evaluateColdStart(budget);

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          buildDir: path.relative(ROOT, buildDir),
          mainPackageBytes: mainBytes,
          mainPackageBudgetBytes: mainBudget,
          subpackageBytes: subBytes,
          totalBytes,
          mainPackagePass: !mainOver,
          subpackageRoots,
          coldStart,
          largestMainFiles: topFiles(mainFiles, 10),
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`[gate] 构建目录：${path.relative(ROOT, buildDir) || buildDir}`);
    console.log(
      `[gate] 主包：${formatBytes(mainBytes)}（${mainFiles.length} 个文件）/ 预算 ${formatBytes(mainBudget)} -> ${mainOver ? 'FAIL' : 'PASS'}`,
    );
    if (subpackageRoots.length > 0) {
      console.log(
        `[gate] 分包：${formatBytes(subBytes)}（${subFiles.length} 个文件，根目录：${subpackageRoots.join(', ')}）`,
      );
    } else {
      console.log('[gate] 分包：未在 game.json 中声明 subpackages');
    }
    console.log(`[gate] 合计：${formatBytes(totalBytes)}`);
    if (mainOver) {
      console.error('[gate] 超出主包预算，体积最大的文件：');
      for (const file of topFiles(mainFiles, 10)) {
        console.error(`       ${formatBytes(file.size).padStart(10)}  ${file.rel}`);
      }
    }
    if (coldStart.status === 'pass' || coldStart.status === 'fail') {
      console.log(
        `[gate] 冷启动：${coldStart.ms}ms / 预算 ${coldStart.budgetMs}ms -> ${coldStart.pass ? 'PASS' : 'FAIL'}`,
      );
    } else {
      console.log(`[gate] 冷启动：未验证（需微信开发者工具/真机实测；预算 ${coldStart.budgetMs}ms）`);
    }
  }

  if (mainOver || coldStart.status === 'fail') {
    process.exitCode = 1;
  }
}

function reportMissing(message, budget) {
  const coldStartBudgetMs = budget.coldStartBudgetMs ?? 3000;
  if (options.json) {
    console.log(
      JSON.stringify(
        {
          buildDir: options.dir,
          verified: false,
          reason: message,
          mainPackageBudgetBytes: options.mainBytes ?? budget.mainPackageBytes ?? DEFAULT_MAIN_BUDGET,
          coldStart: { status: 'unverified', budgetMs: coldStartBudgetMs },
        },
        null,
        2,
      ),
    );
  } else {
    console.warn(`[gate] 未验证：${message}`);
    console.warn(`[gate] 主包 <= ${formatBytes(options.mainBytes ?? budget.mainPackageBytes ?? DEFAULT_MAIN_BUDGET)}：未验证（无构建产物）`);
    console.warn(`[gate] 冷启动 <= ${coldStartBudgetMs}ms：未验证（无构建产物且未提供实测值）`);
  }
  if (options.require) {
    process.exitCode = 2;
  }
}

function evaluateColdStart(budget) {
  const budgetMs = budget.coldStartBudgetMs ?? 3000;
  if (options.coldStartMs === null) {
    return { status: 'unverified', budgetMs };
  }
  const pass = options.coldStartMs <= budgetMs;
  return { status: pass ? 'pass' : 'fail', ms: options.coldStartMs, budgetMs, pass };
}

async function loadBudget(file) {
  const target = file ? path.resolve(process.cwd(), file) : DEFAULT_BUDGET_FILE;
  if (!(await exists(target))) {
    console.warn(`[gate] 未找到预算文件 ${target}，使用默认值`);
    return {};
  }
  try {
    return JSON.parse(await readFile(target, 'utf8'));
  } catch (error) {
    throw new Error(`预算文件解析失败：${target}（${error instanceof Error ? error.message : error}）`);
  }
}

async function readSubpackageRoots(buildDir) {
  const gameJson = path.join(buildDir, 'game.json');
  if (!(await exists(gameJson))) {
    return [];
  }
  try {
    const config = JSON.parse(await readFile(gameJson, 'utf8'));
    const list = config.subpackages ?? config.subPackages ?? [];
    return list
      .map((item) => (item && typeof item === 'object' ? item.root ?? item.name : null))
      .filter((root) => typeof root === 'string' && root.length > 0)
      .map((root) => root.replace(/^\.?\//, '').replace(/\/+$/, ''));
  } catch (error) {
    console.warn(`[gate] game.json 解析失败，按无分包处理（${error instanceof Error ? error.message : error}）`);
    return [];
  }
}

async function listFiles(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full, base)));
    } else if (entry.isFile()) {
      const info = await stat(full);
      files.push({ rel: path.relative(base, full), size: info.size });
    }
  }
  return files;
}

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

function sum(files) {
  return files.reduce((acc, file) => acc + file.size, 0);
}

function topFiles(files, count) {
  return [...files]
    .sort((a, b) => b.size - a.size)
    .slice(0, count)
    .map((file) => ({ rel: file.rel, size: file.size }));
}

function formatBytes(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function parseArgs(argv) {
  const result = {
    dir: DEFAULT_BUILD_DIR,
    budget: null,
    mainBytes: null,
    coldStartMs: null,
    json: false,
    require: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dir') {
      result.dir = requireValue(argv, (i += 1), '--dir');
    } else if (arg === '--budget') {
      result.budget = requireValue(argv, (i += 1), '--budget');
    } else if (arg === '--main-bytes') {
      result.mainBytes = parsePositiveInt(requireValue(argv, (i += 1), '--main-bytes'), '--main-bytes');
    } else if (arg === '--cold-start-ms') {
      result.coldStartMs = parsePositiveInt(requireValue(argv, (i += 1), '--cold-start-ms'), '--cold-start-ms');
    } else if (arg === '--json') {
      result.json = true;
    } else if (arg === '--require') {
      result.require = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        '用法：node tools/build-size-gate/check.mjs [--dir build/wechatgame] [--budget file] [--main-bytes N] [--cold-start-ms N] [--json] [--require]',
      );
      process.exit(0);
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return result;
}

function requireValue(argv, index, flag) {
  const value = argv[index];
  if (!value || value.startsWith('--')) {
    throw new Error(`${flag} 缺少取值`);
  }
  return value;
}

function parsePositiveInt(raw, flag) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${flag} 需为 >= 1 的整数，收到 ${raw}`);
  }
  return value;
}

main().catch((error) => {
  console.error('[gate] 失败：', error instanceof Error ? error.message : error);
  process.exit(1);
});
