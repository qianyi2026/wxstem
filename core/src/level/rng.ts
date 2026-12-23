/**
 * 确定性伪随机数生成器（mulberry32）。
 * 同一 seed 在任何环境下都会得到同一序列，保证关卡可复现。
 */
export interface Rng {
  next(): number;
  /** 返回 [0, maxExclusive) 的整数 */
  int(maxExclusive: number): number;
  pick<T>(items: readonly T[]): T;
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (maxExclusive: number): number => {
    if (maxExclusive <= 0) {
      throw new Error(`int() 需要正整数上界，收到 ${maxExclusive}`);
    }
    return Math.floor(next() * maxExclusive);
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new Error('pick() 不能用于空数组');
    }
    return items[int(items.length)] as T;
  };

  return { next, int, pick };
}
