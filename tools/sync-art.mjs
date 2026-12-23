#!/usr/bin/env node
/**
 * 正式素材接入：把阿乐导出的图集从 art-final 拷进 Cocos resources。
 *
 * 当前接入范围：
 * - ui/tile_gem01..09_*.png      -> assets/resources/art/pattern-N.png（棋盘）
 * - ui/tile_gem01..09_*_slot.png -> assets/resources/art/pattern-N-slot.png（收纳槽）
 * - ui/fx_match_burst_00..07.png -> assets/resources/art/fx/match-burst-N.png（消除特效）
 *
 * 其余 UI 素材（按钮底、图标、logo、数字）暂未接入，仍用 UiKit 几何占位。
 * 源目录不存在或没有素材时不报错，仅提示继续使用占位。
 *
 * 用法：node tools/sync-art.mjs [--check]
 */
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..');
const SOURCE = process.env.ART_FINAL_DIR || '/home/trae/diebaoshi/art-final';
const TARGET = path.join(ROOT, 'assets', 'resources', 'art');
const CHECK_ONLY = process.argv.includes('--check');

const TILE_RE = /^tile_gem(\d{2})_[a-z]+(_slot)?@2x\.png$/i;
const FX_RE = /^fx_match_burst_(\d{2})@2x\.png$/i;

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  if (!(await exists(SOURCE))) {
    console.log(`[art:sync] 素材目录不存在：${SOURCE}`);
    console.log('[art:sync] 继续使用几何占位（PatternArt 回退 UiKit.drawPattern）');
    return;
  }

  const uiDir = path.join(SOURCE, 'ui');
  const files = (await exists(uiDir)) ? await readdir(uiDir) : [];
  const tiles = [];
  const slots = [];
  const bursts = [];

  for (const file of files) {
    const tile = TILE_RE.exec(file);
    if (tile) {
      const target = `pattern-${Number(tile[1])}${tile[2] ? '-slot' : ''}.png`;
      (tile[2] ? slots : tiles).push({ file, target });
      continue;
    }
    const fx = FX_RE.exec(file);
    if (fx) {
      bursts.push({ file, target: path.join('fx', `match-burst-${Number(fx[1])}.png`) });
    }
  }

  const jobs = [...tiles, ...slots.map((item) => ({ ...item, target: item.target })), ...bursts];
  if (jobs.length === 0) {
    console.log(`[art:sync] ${uiDir} 中未找到 tile_gem / fx_match_burst 素材，继续使用几何占位`);
    return;
  }

  if (CHECK_ONLY) {
    console.log(`[art:sync] 可接入 ${jobs.length} 个文件（--check 不写入）`);
  } else {
    await rm(TARGET, { recursive: true, force: true });
    await mkdir(path.join(TARGET, 'fx'), { recursive: true });
    jobs.sort((a, b) => a.target.localeCompare(b.target));
    for (const job of jobs) {
      await copyFile(path.join(uiDir, job.file), path.join(TARGET, job.target));
      console.log(`[art:sync] ${job.file} -> ${path.relative(ROOT, path.join(TARGET, job.target))}`);
    }
  }

  const missingTiles = [];
  const missingSlots = [];
  for (let index = 1; index <= 9; index += 1) {
    if (!tiles.some((item) => item.target === `pattern-${index}.png`)) {
      missingTiles.push(index);
    }
    if (!slots.some((item) => item.target === `pattern-${index}-slot.png`)) {
      missingSlots.push(index);
    }
  }
  if (missingTiles.length > 0) {
    console.log(`[art:sync] 缺棋盘图案 ${missingTiles.join(', ')}，这些图案继续用几何占位`);
  }
  if (missingSlots.length > 0) {
    console.log(`[art:sync] 缺收纳槽图案 ${missingSlots.join(', ')}，回退棋盘图或占位`);
  }
  if (bursts.length < 8) {
    console.log(`[art:sync] 消除特效帧 ${bursts.length}/8，帧不全时用图案残影兜底`);
  }
}

main().catch((error) => {
  console.error('[art:sync] 失败：', error instanceof Error ? error.message : error);
  process.exit(1);
});
