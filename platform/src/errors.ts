/** 平台能力不可用（例如在 Node 中误用微信实现）时抛出 */
export class PlatformUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlatformUnavailableError';
  }
}

/** 把微信回调里的 err 统一转成 Error */
export function toError(err: unknown, fallback: string): Error {
  if (err instanceof Error) {
    return err;
  }
  if (typeof err === 'string' && err.length > 0) {
    return new Error(err);
  }
  if (err && typeof err === 'object' && 'errMsg' in err) {
    const errMsg = (err as { errMsg?: unknown }).errMsg;
    if (typeof errMsg === 'string' && errMsg.length > 0) {
      return new Error(errMsg);
    }
  }
  return new Error(fallback);
}
