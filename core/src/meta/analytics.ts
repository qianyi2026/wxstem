/**
 * 埋点骨架（首版零采集零上报，保留接口不启用）。
 * 业务侧只调用 track(name, props)；当前默认使用的 NoopAnalytics 不做任何上报，
 * 后续需要数据时替换 GameContext 里的实现即可，页面代码无需改动。
 */

export type AnalyticsEventName =
  | 'app_launch'
  | 'page_enter'
  | 'home_enter'
  | 'level_select'
  | 'level_start'
  | 'level_win'
  | 'level_fail'
  | 'level_giveup'
  | 'ad_request'
  | 'ad_result'
  | 'ad_fallback'
  | 'revive'
  | 'boost'
  | 'item_use'
  | 'shop_enter'
  | 'shop_purchase'
  | 'settings_enter'
  | 'settings_change'
  | 'privacy_click'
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

/** 首版默认实现：不采集、不上报，只保留调用接口 */
export class NoopAnalytics implements Analytics {
  track(_name: AnalyticsEventName, _props?: Record<string, string | number | boolean>): void {
    // 零采集零上报：有意留空
  }

  flush(): void {
    // 零采集零上报：有意留空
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
