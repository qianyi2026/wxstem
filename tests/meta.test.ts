import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BufferedAnalytics,
  DEFAULT_AD_RULES,
  MemoryAnalytics,
  completeLevel,
  createDefaultSave,
  emptyRunAdUsage,
  evaluateAd,
  normalizeDaily,
  parseSave,
  recordAdUse,
  resolveRewardedPlayback,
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

test('每日频控写入 daily 使用量', () => {
  const run = emptyRunAdUsage();
  const daily = { date: TODAY, usedToday: DEFAULT_AD_RULES.dailyLimit };
  const decision = evaluateAd('boost_shuffle', run, daily, TODAY);
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'daily_limit');
});

test('跨天自动重置每日频控', () => {
  const daily = normalizeDaily({ date: '2026-12-22', usedToday: 20 }, TODAY);
  assert.deepEqual(daily, { date: TODAY, usedToday: 0 });
  assert.equal(evaluateAd('revive', emptyRunAdUsage(), daily, TODAY).allowed, true);
});

test('无广告填充时走保底发放', () => {
  assert.deepEqual(resolveRewardedPlayback(true), { granted: true, source: 'ad' });
  assert.deepEqual(resolveRewardedPlayback(false), { granted: true, source: 'fallback' });
});

test('存档默认值与损坏数据回退', () => {
  const save = createDefaultSave(TODAY);
  assert.equal(save.version, 1);
  assert.equal(save.unlockedLevel, 1);
  assert.equal(save.coins, 0);

  const repaired = parseSave({ version: 99, coins: -5 }, TODAY);
  assert.deepEqual(repaired, save);
});

test('通关解锁下一关、累计金币并记录最好步数', () => {
  const save = createDefaultSave(TODAY);
  const first = completeLevel(save, { levelId: 'L001', levelIndex: 1, moves: 20, today: TODAY });
  assert.equal(first.unlockedLevel, 2);
  assert.equal(first.coins, 10);
  assert.deepEqual(first.levels.L001, { cleared: true, bestMoves: 20, stars: 3 });

  const second = completeLevel(first, { levelId: 'L001', levelIndex: 1, moves: 18, today: TODAY });
  assert.equal(second.coins, 12);
  assert.equal(second.levels.L001.bestMoves, 18);
});

test('存档解析保留合法字段并夹紧范围', () => {
  const parsed = parseSave(
    {
      version: 1,
      unlockedLevel: 999,
      coins: 42,
      levels: { L002: { cleared: true, bestMoves: 12, stars: 5 } },
      ads: { date: TODAY, usedToday: 3, totalUsed: 9 },
      settings: { sound: false, vibration: true },
    },
    TODAY,
    40,
  );
  assert.equal(parsed.unlockedLevel, 40);
  assert.equal(parsed.coins, 42);
  assert.deepEqual(parsed.levels.L002, { cleared: true, bestMoves: 12, stars: 3 });
  assert.equal(parsed.ads.usedToday, 3);
  assert.equal(parsed.settings.sound, false);
});

test('埋点缓冲达到上限自动下发', () => {
  const sink = new MemoryAnalytics();
  const analytics = new BufferedAnalytics(sink, 2, () => 1000);
  analytics.track('app_launch');
  assert.equal(sink.events.length, 0);
  analytics.track('level_start', { level: 1 });
  assert.equal(sink.events.length, 2);
  assert.equal(sink.events[1]?.props?.level, 1);
  assert.equal(analytics.pending, 0);

  analytics.track('level_win');
  analytics.flush();
  assert.equal(sink.events.length, 3);
});
