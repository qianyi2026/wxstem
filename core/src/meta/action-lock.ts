/**
 * 同帧/并发操作节流锁（纯 TS）。
 *
 * 购买、使用道具、广告增益等异步操作前 tryAcquire()，结束后 release()；
 * 重复点击在锁未释放时直接返回 false，保证只生效一次。
 */
export class ActionLock {
  private locked = false;

  get isLocked(): boolean {
    return this.locked;
  }

  tryAcquire(): boolean {
    if (this.locked) {
      return false;
    }
    this.locked = true;
    return true;
  }

  release(): void {
    this.locked = false;
  }

  /** 包裹异步操作：已在执行中时返回 undefined，不重复执行 */
  async run<T>(action: () => Promise<T>): Promise<T | undefined> {
    if (!this.tryAcquire()) {
      return undefined;
    }
    try {
      return await action();
    } finally {
      this.release();
    }
  }
}
