/**
 * 埋点骨架：业务侧只调用 track(name, props)，由 sink 决定上报方式。
 * M2 默认接控制台 / 内存缓冲，后续替换为微信自定义分析即可。
 */

export type AnalyticsEventName =
  | 'app_launch'
  | 'home_enter'
  | 'level_select'
  | 'level_start'
  | 'level_win'
  | 'level_fail'
  | 'ad_request'
  | 'ad_result'
  | 'revive'
  | 'boost'
  | 'save_write';

export interface AnalyticsEvent {
  readonly name: AnalyticsEventName;
  readonly ts: number;
  readonly props?: Readonly<Record<string, string | number | boolean>>;
}

export interface AnalyticsSink {
  send(event: AnalyticsEvent): void;
}

export interface Analytics {
  track(name: AnalyticsEventName, props?: Record<string, string | number | boolean>): void;
  flush(): void;
}

export class MemoryAnalytics implements AnalyticsSink {
  readonly events: AnalyticsEvent[] = [];

  send(event: AnalyticsEvent): void {
    this.events.push(event);
  }
}

/** 带缓冲的埋点实现：达到上限或手动 flush 时下发 */
export class BufferedAnalytics implements Analytics {
  private readonly buffer: AnalyticsEvent[] = [];
  private readonly sink: AnalyticsSink | null;
  private readonly limit: number;
  private readonly now: () => number;

  constructor(sink: AnalyticsSink | null = null, limit = 20, now: () => number = () => Date.now()) {
    this.sink = sink;
    this.limit = limit;
    this.now = now;
  }

  track(name: AnalyticsEventName, props?: Record<string, string | number | boolean>): void {
    const event: AnalyticsEvent = { name, ts: this.now(), ...(props ? { props } : {}) };
    this.buffer.push(event);
    if (this.buffer.length >= this.limit) {
      this.flush();
    }
  }

  flush(): void {
    if (!this.sink || this.buffer.length === 0) {
      this.buffer.length = 0;
      return;
    }
    for (const event of this.buffer) {
      this.sink.send(event);
    }
    this.buffer.length = 0;
  }

  get pending(): number {
    return this.buffer.length;
  }
}
