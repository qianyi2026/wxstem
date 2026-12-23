/**
 * 把工程外的纯 TS / 配置镜像到 assets 内，供 Cocos Creator 资源库编译：
 * - core/src     -> assets/scripts/generated/core
 * - platform/src -> assets/scripts/generated/platform
 * - configs      -> assets/resources/configs
 *
 * 源目录是唯一事实来源；镜像目录已被 .gitignore 忽略。
 * 用法：
 *   node tools/sync-shared.mjs           写入镜像
 *   node tools/sync-shared.mjs --check   只检查镜像是否与源一致（CI 用）
 */
import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..');
const JOBS = [
  { from: 'core/src', to: 'assets/scripts/generated/core' },
  { from: 'platform/src', to: 'assets/scripts/generated/platform' },
  { from: 'configs', to: 'assets/resources/configs' },
];

const checkOnly = process.argv.includes('--check');

async function listFiles(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full, base)));
    } else if (entry.isFile()) {
      files.push(path.relative(base, full));
    }
  }
  return files.sort();
}

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function checkJob(job) {
  const source = path.join(ROOT, job.from);
  const target = path.join(ROOT, job.to);
  if (!(await exists(target))) {
    return [`缺少镜像目录：${job.to}（执行 npm run sync）`];
  }
  const sourceFiles = await listFiles(source);
  const targetFiles = await listFiles(target);
  const problems = [];

  for (const file of sourceFiles) {
    if (!targetFiles.includes(file)) {
      problems.push(`缺少：${path.join(job.to, file)}`);
      continue;
    }
    const [a, b] = await Promise.all([
      readFile(path.join(source, file)),
      readFile(path.join(target, file)),
    ]);
    if (!a.equals(b)) {
      problems.push(`内容过期：${path.join(job.to, file)}`);
    }
  }
  for (const file of targetFiles) {
    if (!sourceFiles.includes(file)) {
      problems.push(`多余：${path.join(job.to, file)}`);
    }
  }
  return problems;
}

async function syncJob(job) {
  const source = path.join(ROOT, job.from);
  const target = path.join(ROOT, job.to);
  if (!(await exists(source))) {
    throw new Error(`同步源不存在：${job.from}`);
  }
  await rm(target, { recursive: true, force: true });
  await mkdir(path.dirname(target), { recursive: true });
  await cp(source, target, { recursive: true });
  console.log(`[sync] ${job.from} -> ${job.to}`);
}

async function main() {
  if (checkOnly) {
    let failed = false;
    for (const job of JOBS) {
      const problems = await checkJob(job);
      if (problems.length === 0) {
        console.log(`[sync:check] 一致 ${job.to}`);
        continue;
      }
      failed = true;
      console.error(`[sync:check] 不一致 ${job.to}`);
      for (const problem of problems.slice(0, 10)) {
        console.error(`  - ${problem}`);
      }
    }
    if (failed) {
      console.error('[sync:check] 失败：请执行 npm run sync 后提交/重新构建');
      process.exit(1);
    }
    return;
  }

  for (const job of JOBS) {
    await syncJob(job);
  }
}

main().catch((error) => {
  console.error('[sync] 失败：', error instanceof Error ? error.message : error);
  process.exit(1);
});
