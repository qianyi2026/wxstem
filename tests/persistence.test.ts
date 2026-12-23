/**
 * 存档写入容错单测（R3 / R4）。
 *
 * 覆盖三条路径：
 * 1. 首次写入抛错、重试成功；
 * 2. 两次都抛错、不崩不抛；
 * 3. 失败后环境恢复、下一次写入成功。
 * 以及并发保护（R4 OBS-02）与扣费不重复（R4 OBS-01）。
 * 并断言：内存态不丢、重试只重写同一份快照（不重复发奖/不重复计次）。
 *
 * 说明：GameContext 依赖 cc（经 AdConfig），无法在 Node 中直接实例化；
 * 其接线由 tests/r1-guards.test.ts 的静态守卫覆盖。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INITIAL_COINS,
  SavePersister,
  createDefaultSave,
  emptyRunAdUsage,
  recordAdUse,
} from '../core/src/index';
import type { PersistOutcome, SaveDataV1 } from '../core/src/index';

const TODAY = '2026-12-23';

function saveWithCoins(coins: number): SaveDataV1 {
  return { ...createDefaultSave(TODAY), coins };
}

test('首次写入抛错后重试成功：内存态不丢，重试写同一份快照', async () => {
  const save = createDefaultSave(TODAY);
  const writes: SaveDataV1[] = [];
  let attempts = 0;
  let delays = 0;

  const persister = new SavePersister(
    async (snapshot) => {
      attempts += 1;
      writes.push(snapshot);
      if (attempts === 1) {
        throw new Error('disk full');
      }
    },
    {
      retryDelay: async () => {
        delays += 1;
      },
    },
  );

  const outcome = await persister.persist(save);

  assert.equal(outcome.ok, true);
  assert.equal(outcome.attempts, 2);
  assert.equal(attempts, 2);
  // 重试等待了一次（默认下一帧），不是同帧死循环
  assert.equal(delays, 1);
  assert.deepEqual(writes[1], save);
  assert.equal(save.coins, INITIAL_COINS);
  assert.equal(save.unlockedLevel, 1);
});

test('连续两次写入抛错：不崩溃、返回失败、内存态保留', async () => {
  const save = createDefaultSave(TODAY);
  let attempts = 0;
  let delays = 0;
  const persister = new SavePersister(
    async () => {
      attempts += 1;
      throw new Error('storage unavailable');
    },
    {
      retryDelay: async () => {
        delays += 1;
      },
    },
  );

  let crashed = false;
  let outcome: PersistOutcome | null = null;
  try {
    outcome = await persister.persist(save);
  } catch {
    crashed = true;
  }

  assert.equal(crashed, false);
  assert.notEqual(outcome, null);
  assert.equal(outcome?.ok, false);
  assert.equal(outcome?.attempts, 2);
  assert.equal(attempts, 2);
  // 只重试一次，不会无限重写
  assert.equal(delays, 1);
  assert.equal(save.coins, INITIAL_COINS);
  assert.equal(save.unlockedLevel, 1);
});

test('两次失败后环境恢复：下一次写入一次成功', async () => {
  const save = createDefaultSave(TODAY);
  let remainingFailures = 2;
  let attempts = 0;
  const persister = new SavePersister(
    async () => {
      attempts += 1;
      if (remainingFailures > 0) {
        remainingFailures -= 1;
        throw new Error('storage unavailable');
      }
    },
    { retryDelay: async () => undefined },
  );

  const first = await persister.persist(save);
  assert.equal(first.ok, false);
  assert.equal(attempts, 2);

  const second = await persister.persist(save);
  assert.equal(second.ok, true);
  assert.equal(second.attempts, 1);
  assert.equal(attempts, 3);
});

test('写入重试不会重复发奖：广告计数只加一次', async () => {
  const base = createDefaultSave(TODAY);
  const recorded = recordAdUse('revive', emptyRunAdUsage(), { date: TODAY, usedToday: 0 }, TODAY);
  const next: SaveDataV1 = {
    ...base,
    adDailyDate: recorded.daily.date,
    adDailyCount: recorded.daily.usedToday,
    adTotalUsed: base.adTotalUsed + 1,
  };

  const writes: SaveDataV1[] = [];
  let attempts = 0;
  const persister = new SavePersister(
    async (snapshot) => {
      attempts += 1;
      writes.push(snapshot);
      if (attempts === 1) {
        throw new Error('storage busy');
      }
    },
    { retryDelay: async () => undefined },
  );

  const outcome = await persister.persist(next);

  assert.equal(outcome.ok, true);
  assert.equal(writes.length, 2);
  // 两次写入内容一致：重试只重写快照，不会再执行一次发奖/计次
  assert.equal(writes[0]?.adDailyCount, 1);
  assert.equal(writes[1]?.adDailyCount, 1);
  assert.equal(writes[0]?.adTotalUsed, 1);
  assert.equal(next.adDailyCount, 1);
});

test('R4 OBS-02：失败重试窗口内另一个写入成功，旧快照被丢弃不会打回', async () => {
  const writes: number[] = [];
  let failedOnce = false;
  const retryGate: { signal?: () => void; release?: () => void } = {};
  const retryStarted = new Promise<void>((resolve) => {
    retryGate.signal = resolve;
  });

  const persister = new SavePersister(
    async (save) => {
      writes.push(save.coins);
      if (!failedOnce) {
        failedOnce = true;
        throw new Error('storage busy');
      }
    },
    {
      retryDelay: () => {
        retryGate.signal?.();
        return new Promise<void>((resolve) => {
          retryGate.release = resolve;
        });
      },
    },
  );

  // 旧请求（500）首次失败，卡在下一帧重试
  const older = persister.persist(saveWithCoins(500));
  await retryStarted;
  // 重试窗口内来了新请求（300），并先成功落盘
  const newer = persister.persist(saveWithCoins(300));
  retryGate.release?.();
  const [olderOutcome, newerOutcome] = await Promise.all([older, newer]);

  // 旧快照被判定过期直接丢弃，不会在重试里把 300 打回 500
  assert.equal(olderOutcome.superseded, true);
  assert.equal(olderOutcome.ok, true);
  assert.equal(newerOutcome.ok, true);
  assert.equal(newerOutcome.superseded, undefined);
  assert.deepEqual(writes, [500, 300]);
});

test('R4 OBS-02：同帧连续写入只落最新快照，旧请求一次都不写', async () => {
  const writes: number[] = [];
  const persister = new SavePersister(async (save) => {
    writes.push(save.coins);
  });

  const older = persister.persist(saveWithCoins(500));
  const newer = persister.persist(saveWithCoins(300));
  const [olderOutcome, newerOutcome] = await Promise.all([older, newer]);

  assert.equal(olderOutcome.superseded, true);
  assert.equal(olderOutcome.attempts, 0);
  assert.equal(newerOutcome.ok, true);
  assert.deepEqual(writes, [300]);
});

test('R4 OBS-01：金币扣费快照写入重试不会重复扣费', async () => {
  const base = createDefaultSave(TODAY);
  const afterSpend: SaveDataV1 = { ...base, coins: base.coins - 30 };
  const writes: number[] = [];
  let attempts = 0;
  const persister = new SavePersister(
    async (save) => {
      attempts += 1;
      writes.push(save.coins);
      if (attempts === 1) {
        throw new Error('storage busy');
      }
    },
    { retryDelay: async () => undefined },
  );

  const outcome = await persister.persist(afterSpend);

  assert.equal(outcome.ok, true);
  // 两次写的是同一份扣后快照（70），不会写成 100 - 30 - 30
  assert.deepEqual(writes, [70, 70]);
  assert.equal(afterSpend.coins, 70);
});
