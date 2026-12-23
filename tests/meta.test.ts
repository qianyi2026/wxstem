import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BufferedAnalytics,
  DEFAULT_AD_RULES,
  DEGRADE_COSTS,
  MemoryAnalytics,
  NoopAnalytics,
  completeLevel,
  createDefaultSave,
  emptyRunAdUsage,
  evaluateAd,
  normalizeDaily,
  parseSave,
  recordAdUse,
  resolveRewardedPlayback,
  SAVE_KEY,
  starsForRun,
} from '../core/src/index';

const TODAY = '2026-12-23';

test('复活单局 1 次、增益单局 2 次、总上限 3 次', () => {
  let run = emptyRunAdUsage();
  const daily = { date: TODAY, usedToday: 0 };

  assert.equal(evaluateAd('revive', run, daily, TODAY).allowed, true);
  let recorded = recordAdUse('revive', run, daily, TODAY);
  run = recorded.run;
  assert.equal(run.revive, 1);
  assert.equal(run.total, 1);
  assert.equal(evaluateAd('revive', run, recorded.daily, TODAY).reason, 'placement_limit');

  recorded = recordAdUse('boost_shuffle', run, recorded.daily, TODAY);
  run = recorded.run;
  recorded = recordAdUse('boost_slots', run, recorded.daily, TODAY);
  run = recorded.run;
  assert.equal(run.boost, 2);
  assert.equal(run.total, 3);
  assert.equal(evaluateAd('boost_shuffle', run, recorded.daily, TODAY).reason, 'run_total_limit');
  assert.equal(DEFAULT_AD_RULES.totalPerRun, 3);
});

test('每日频控上限 20，计数写入 daily', () => {
  const run = emptyRunAdUsage();
  const daily = { date: TODAY, usedToday: DEFAULT_AD_RULES.dailyLimit };
  assert.equal(evaluateAd('boost_shuffle', run, daily, TODAY).reason, 'daily_limit');

  const recorded = recordAdUse('revive', run, { date: TODAY, usedToday: 19 }, TODAY);
  assert.equal(recorded.daily.usedToday, 20);
  const clamped = recordAdUse('revive', run, { date: TODAY, usedToday: 25 }, TODAY);
  assert.equal(clamped.daily.usedToday, 20);
});

test('每日计数按本地日期单调比较：前拨重置、回拨不重置', () => {
  assert.deepEqual(normalizeDaily({ date: '2026-12-22', usedToday: 20 }, TODAY), { date: TODAY, usedToday: 0 });
  assert.deepEqual(normalizeDaily({ date: '2026-12-24', usedToday: 7 }, TODAY), { date: '2026-12-24', usedToday: 7 });
  assert.equal(evaluateAd('revive', emptyRunAdUsage(), { date: '2026-12-24', usedToday: 20 }, TODAY).reason, 'daily_limit');
});

test('未看完广告不发奖；广告不可用时按金币降级价', () => {
  assert.deepEqual(resolveRewardedPlayback(true), { granted: true, source: 'ad' });
  assert.deepEqual(resolveRewardedPlayback(false), { granted: false, source: 'none' });
  assert.equal(DEGRADE_COSTS.revive, 50);
  assert.equal(DEGRADE_COSTS.boost_shuffle, 30);
  assert.equal(DEGRADE_COSTS.boost_slots, 30);
});

test('R-02 星级四态：2★ 干净通关，3★ 再加 3 连击，复活/道具封顶 1★', () => {
  assert.equal(starsForRun({ revived: false, usedItem: false, maxCombo: 0 }), 2);
  assert.equal(starsForRun({ revived: false, usedItem: false, maxCombo: 3 }), 3);
  assert.equal(starsForRun({ revived: false, usedItem: false, maxCombo: 2 }), 2);
  assert.equal(starsForRun({ revived: false, usedItem: true, maxCombo: 5 }), 1);
  // 复活后即使打出连击也不升星
  assert.equal(starsForRun({ revived: true, usedItem: false, maxCombo: 9 }), 1);
  assert.equal(starsForRun({ revived: true, usedItem: true, maxCombo: 9 }), 1);
});

test('存档默认值：100 金币、道具 2/1/1、引导未完成', () => {
  const save = createDefaultSave(TODAY);
  assert.equal(save.version, 1);
  assert.equal(save.unlockedLevel, 1);
  assert.equal(save.levelProgress.length, 40);
  assert.equal(save.levelProgress[0], 1);
  assert.equal(save.levelProgress[1], 0);
  assert.equal(SAVE_KEY, 'save_v1');
  assert.equal(save.coins, 100);
  assert.deepEqual(save.items, { undo: 2, shuffle: 1, remove: 1 });
  assert.equal(save.tutorialDone, false);
  assert.deepEqual(save.settings, { sound: true, vibrate: true });
  assert.equal(save.adDailyCount, 0);
  assert.equal(save.levelStars.length, 40);
  assert.equal(save.levelFirstClear.length, 40);

  const repaired = parseSave({ version: 99, coins: -5 }, TODAY);
  assert.deepEqual(repaired, save);
});

test('通关：首通按星级 20/30/40，重玩固定 10，星级只升不降', () => {
  const save = createDefaultSave(TODAY);
  const oneStar = completeLevel(save, { levelId: 'L001', levelIndex: 1, moves: 40, today: TODAY, starRating: 1 });
  assert.equal(oneStar.coins, 120);
  assert.equal(oneStar.unlockedLevel, 2);
  assert.equal(oneStar.levelProgress[0], 2);
  assert.equal(oneStar.levelProgress[1], 1);
  assert.equal(oneStar.levelProgress[2], 0);
  assert.deepEqual(oneStar.levels.L001, { cleared: true, bestMoves: 40, stars: 1 });

  const threeStar = completeLevel(save, { levelId: 'L002', levelIndex: 2, moves: 20, today: TODAY, starRating: 3 });
  assert.equal(threeStar.coins, 140);
  // 2★ 及以上首通额外发 1 个道具
  const itemTotal = threeStar.items.undo + threeStar.items.shuffle + threeStar.items.remove;
  assert.equal(itemTotal, 5);

  const replay = completeLevel(oneStar, { levelId: 'L001', levelIndex: 1, moves: 30, today: TODAY, starRating: 1 });
  assert.equal(replay.coins, 130);
  assert.equal(replay.levels.L001.stars, 1);
  assert.equal(replay.levels.L001.bestMoves, 30);
});

test('存档解析：钳制越界值并保留引导标记', () => {
  const parsed = parseSave(
    {
      version: 1,
      unlockedLevel: 999,
      coins: 9_999_999,
      levels: { L002: { cleared: true, bestMoves: 12, stars: 5 } },
      ads: { date: TODAY, usedToday: 99, totalUsed: 9 },
      settings: { sound: false, vibrate: true },
      items: { undo: 999, shuffle: -1, remove: 3 },
      tutorialDone: true,
    },
    TODAY,
    40,
  );
  assert.equal(parsed.unlockedLevel, 40);
  assert.equal(parsed.coins, 999999);
  assert.deepEqual(parsed.levels.L002, { cleared: true, bestMoves: 12, stars: 3 });
  assert.equal(parsed.adDailyCount, 20);
  assert.equal(parsed.settings.sound, false);
  assert.equal(parsed.settings.vibrate, true);
  assert.deepEqual(parsed.items, { undo: 99, shuffle: 0, remove: 3 });
  assert.equal(parsed.tutorialDone, true);
  assert.equal(parsed.levelStars[1], 3);
  assert.equal(parsed.levelFirstClear[1], true);
});

test('埋点：默认 Noop 不上报，缓冲实现达到上限自动下发', () => {
  const noop = new NoopAnalytics();
  noop.track('app_launch');
  noop.flush();

  const sink = new MemoryAnalytics();
  const analytics = new BufferedAnalytics(sink, 2, () => 1000);
  analytics.track('app_launch');
  assert.equal(sink.events.length, 0);
  analytics.track('level_start', { level: 1 });
  assert.equal(sink.events.length, 2);
  assert.equal(analytics.pending, 0);
});
