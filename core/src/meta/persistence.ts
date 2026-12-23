/**
 * 存档写入容错（纯 TS）：写入失败重试一次（默认下一帧），二次失败不抛错。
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

  constructor(writer: SaveWriter, options: PersistOptions = {}) {
    this.writer = writer;
    this.retryDelay = options.retryDelay ?? defaultDelay;
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 2);
  }

  async persist(save: SaveDataV1): Promise<PersistOutcome> {
    let error: unknown;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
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
