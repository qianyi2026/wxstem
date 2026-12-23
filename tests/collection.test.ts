import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLLECTION_MAX_COUNT,
  StackGame,
  collectionStars,
  collectionSummary,
  createDefaultSave,
  createEmptyCollection,
  parseCollection,
  parseSave,
  recordCollectionRun,
} from '../core/src/index';
import type { LevelConfig } from '../core/src/index';

const TODAY = '2026-12-23';

/** 旧版存档（无 collection 字段） */
function legacySaveRaw(): Record<string, unknown> {
  return {
    version: 1,
    unlockedLevel: 6,
    coins: 220,
    levels: { 'level-001': { cleared: true, bestMoves: 48, stars: 3 } },
    levelStars: new Array<number>(40).fill(0).map((_, index) => (index === 0 ? 3 : 0)),
    levelFirstClear: new Array<boolean>(40).fill(false).map((_, index) => index === 0),
    levelProgress: new Array<number>(40).fill(0).map((_, index) => (index < 6 ? 1 : 0)),
    adDailyDate: TODAY,
    adDailyCount: 2,
    adTotalUsed: 5,
    settings: { sound: true, vibrate: false },
    items: { undo: 3, shuffle: 2, remove: 1 },
    tutorialDone: true,
  };
}

test('图鉴：老存档无 collection 时初始化为空且不回填', () => {
  const save = parseSave(legacySaveRaw(), TODAY);
  assert.equal(save.unlockedLevel, 6);
  assert.equal(save.coins, 220);
  assert.deepEqual(save.collection, { v: 1, items: {}, badge: false });
  assert.equal(save.collection.items['01'], undefined);
  assert.equal(collectionSummary(save.collection).unlocked, 0);
});

test('图鉴：字段损坏时逐项容错，不报错', () => {
  assert.deepEqual(parseCollection('bad'), createEmptyCollection());
  assert.deepEqual(parseCollection([]), createEmptyCollection());
  assert.deepEqual(parseCollection({ v: 2, items: { '01': { c: 5, ts: 1 } } }), createEmptyCollection());

  const parsed = parseCollection({
    v: 1,
    badge: 'yes',
    items: {
      '01': { c: 12, ts: 1735000000 },
      '02': { c: -3, ts: 1 },
      '03': { c: 0, ts: 1 },
      '04': { c: '9', ts: 1 },
      '05': { c: 7, ts: -100 },
      '99': { c: 8, ts: 1 },
      '06': 'not-an-object',
      '07': { c: Number.MAX_SAFE_INTEGER, ts: Number.MAX_SAFE_INTEGER },
    },
  });
  assert.equal(parsed.items['01']?.c, 12);
  assert.equal(parsed.items['02'], undefined, '负数丢弃');
  assert.equal(parsed.items['03'], undefined, 'c=0 视为未解锁');
  assert.equal(parsed.items['04'], undefined, '非数字丢弃');
  assert.equal(parsed.items['05']?.ts, 0, '时间戳负数钳到 0');
  assert.equal(parsed.items['99'], undefined, '未知编号丢弃');
  assert.equal(parsed.items['06'], undefined, '结构错误丢弃');
  assert.equal(parsed.items['07']?.c, COLLECTION_MAX_COUNT, 'c 上限钳制');
  assert.equal(parsed.badge, false);
});

test('图鉴：三星阈值 10 / 40 / 120 边界', () => {
  const cases: Array<[number, number]> = [
    [0, 0],
    [9, 0],
    [10, 1],
    [39, 1],
    [40, 2],
    [119, 2],
    [120, 3],
    [COLLECTION_MAX_COUNT, 3],
  ];
  for (const [count, stars] of cases) {
    assert.equal(collectionStars(count), stars, `c=${count}`);
  }
});

test('图鉴：首见解锁累加、重复不覆盖首次时间、集齐点亮徽章', () => {
  const first = recordCollectionRun(createEmptyCollection(), new Map([[2, 3], [5, 3]]), 1000);
  assert.deepEqual(first.unlockedIds, ['02', '05']);
  assert.equal(first.collection.items['02']?.c, 3);
  assert.equal(first.collection.items['02']?.ts, 1000);
  assert.equal(first.collection.badge, false);

  const second = recordCollectionRun(first.collection, new Map([[2, 3]]), 2000);
  assert.deepEqual(second.unlockedIds, []);
  assert.equal(second.collection.items['02']?.c, 6);
  assert.equal(second.collection.items['02']?.ts, 1000, '首次时间不被覆盖');

  let collection = second.collection;
  for (let pattern = 1; pattern <= 9; pattern += 1) {
    collection = recordCollectionRun(collection, new Map([[pattern, 1]]), 3000).collection;
  }
  assert.equal(collectionSummary(collection).unlocked, 9);
  assert.equal(collection.badge, true);
});

test('图鉴：只统计本局消除过的图案，未消除的不写入', () => {
  const save = createDefaultSave(TODAY);
  const result = recordCollectionRun(save.collection, new Map([[1, 6]]), 1735000000);
  assert.equal(result.collection.items['01']?.c, 6);
  assert.equal(result.collection.items['02'], undefined);
});

test('图鉴：对局核心按实际消除块数累计（每消 3 块 +3）', () => {
  const blocks = [
    ...Array.from({ length: 6 }, (_, index) => ({
      id: `b${index}`,
      layer: 0,
      row: 0,
      col: index,
      pattern: 1,
    })),
  ];
  const level: LevelConfig = {
    schemaVersion: 2,
    id: 'level-test',
    name: '测试关',
    rows: 1,
    cols: 6,
    layers: 1,
    patternCount: 1,
    blocks,
    estimatedSeconds: 60,
    seed: 1,
  };
  const game = new StackGame(level, 7);
  for (let i = 0; i < 6; i += 1) {
    const result = game.click(`b${i}`);
    assert.equal(result.accepted, true);
  }
  assert.equal(game.status, 'won');
  assert.equal(game.patternClearCounts.get(1), 6);
  // 复活/移出不计入：该关未触发，保持 6
  assert.equal(game.patternClearCounts.size, 1);
});

test('图鉴：越界 c 累加后仍钳制在上限', () => {
  const base = parseCollection({ v: 1, items: { '01': { c: COLLECTION_MAX_COUNT - 2, ts: 1 } } });
  const result = recordCollectionRun(base, new Map([[1, 3]]), 2);
  assert.equal(result.collection.items['01']?.c, COLLECTION_MAX_COUNT);
});
