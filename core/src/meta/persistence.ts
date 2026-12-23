/**
 * 存档写入容错（纯 TS）：
 * - 单次写入包 try/catch，失败重试一次（默认下一帧），二次失败不抛错；
 * - 写入串行 + 请求序号：只有最新一次请求的快照允许落盘，过期请求重试前直接丢弃，
 *   避免「旧快照在重试窗口里后写、把新值打回」（R4 OBS-02）。
 *
 * 约定：
 * - 写入使用调用时的存档快照，失败不会回滚内存态；
 * - 二次失败返回 ok=false，由上层做非阻断提示，并在下一次写入时继续尝试；
 * - 同一次持久化最多写 2 次，不会重复执行业务发奖逻辑。
 */
import type { SaveDataV1 } from './save';

export type SaveWriter = (save: SaveDataV1) => Promise<void>;

export interface PersistOutcome {
  readonly ok: boolean;
  readonly attempts: number;
  /** true 表示本次请求已被更新的一次写入取代、没有落盘（结果由更新的那次负责） */
  readonly superseded?: boolean;
  readonly error?: unknown;
}

export interface PersistOptions {
  /** 重试等待，默认下一帧（setTimeout 0），测试可注入 */
  readonly retryDelay?: () => Promise<void>;
  /** 最多尝试次数，默认 2（首次 + 重试 1 次） */
  readonly maxAttempts?: number;
}

const defaultDelay = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export class SavePersister {
  private readonly writer: SaveWriter;
  private readonly retryDelay: () => Promise<void>;
  private readonly maxAttempts: number;
  /** 已发起的请求总数 */
  private requestSeq = 0;
  /** 最新请求序号：只有等于它的请求才允许写盘 */
  private latestSeq = 0;
  /** 写盘串行队列：避免多次写入交错、旧值后到 */
  private queue: Promise<void> = Promise.resolve();

  constructor(writer: SaveWriter, options: PersistOptions = {}) {
    this.writer = writer;
    this.retryDelay = options.retryDelay ?? defaultDelay;
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 2);
  }

  async persist(save: SaveDataV1): Promise<PersistOutcome> {
    const seq = this.requestSeq + 1;
    this.requestSeq = seq;
    // 同步打上「最新请求」标记：同帧连续调用时，先入队的旧快照在真正写入前就会被判过期
    this.latestSeq = seq;

    let outcome: PersistOutcome = { ok: false, attempts: 0, superseded: true };
    const task = this.queue.then(async () => {
      outcome = await this.run(seq, save);
    });
    // 单个任务不向外抛错（run 内部已 try/catch），这里只保证队列继续
    this.queue = task.then(
      () => undefined,
      () => undefined,
    );
    await task;
    return outcome;
  }

  private async run(seq: number, save: SaveDataV1): Promise<PersistOutcome> {
    let error: unknown;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      // 已有更新请求：旧快照直接丢弃，避免把新值打回
      if (seq !== this.latestSeq) {
        return { ok: true, attempts: attempt - 1, superseded: true };
      }
      try {
        await this.writer(save);
        return { ok: true, attempts: attempt };
      } catch (caught) {
        error = caught;
        if (attempt < this.maxAttempts) {
          await this.retryDelay();
        }
      }
    }
    return { ok: false, attempts: this.maxAttempts, error };
  }
}
