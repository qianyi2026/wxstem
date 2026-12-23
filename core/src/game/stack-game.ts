/**
 * 叠宝石核心对局状态机（纯 TS，无引擎/平台依赖）。
 *
 * 关键约定（与策划口径一致）：
 * - 点击当帧先完成规则结算，返回的事件只用于驱动表现层动画；
 * - 收纳槽最多 7 格，点击后按图案自动归位；
 * - 同图案满 3 个立即消除；
 * - 无倒计时、无体力；槽满且消除后仍满即失败；
 * - 清空棋盘即通关。
 */
import { createRng } from '../level/rng';
import type { BlockDef, LevelConfig } from '../level/schema';

export type GameStatus = 'playing' | 'won' | 'lost';
export type ClickRejectReason = 'not_playing' | 'not_found' | 'blocked' | 'tray_full';
export type BoostKind = 'shuffle' | 'extra_slots';

export interface TraySlot {
  readonly blockId: string;
  readonly pattern: number;
}

export type GameEvent =
  | { readonly type: 'pick'; readonly blockId: string; readonly pattern: number; readonly traySize: number }
  | { readonly type: 'match'; readonly pattern: number; readonly blockIds: readonly string[] }
  | { readonly type: 'win' }
  | { readonly type: 'lose'; readonly reason: 'tray_full' }
  | { readonly type: 'revive'; readonly cleared: readonly string[]; readonly traySize: number }
  | { readonly type: 'shuffle'; readonly moved: number }
  | { readonly type: 'slots'; readonly capacity: number };

export interface ClickResult {
  readonly accepted: boolean;
  readonly reason?: ClickRejectReason;
  readonly events: readonly GameEvent[];
}

export interface ReviveResult {
  readonly ok: boolean;
  readonly cleared: readonly string[];
  readonly events: readonly GameEvent[];
}

export interface ShuffleResult {
  readonly moved: number;
  readonly events: readonly GameEvent[];
}

interface MutableBlock {
  id: string;
  layer: number;
  row: number;
  col: number;
  pattern: number;
}

const BASE_SLOTS = 7;

export class StackGame {
  readonly level: LevelConfig;

  private readonly blocks = new Map<string, MutableBlock>();
  private readonly stacks = new Map<string, MutableBlock[]>();
  private readonly remaining = new Set<string>();
  private readonly traySlots: TraySlot[] = [];

  private statusValue: GameStatus = 'playing';
  private capacityValue: number;
  private movesValue = 0;
  private matchedValue = 0;

  constructor(level: LevelConfig, baseSlots = BASE_SLOTS) {
    this.level = level;
    this.capacityValue = baseSlots;

    for (const block of level.blocks) {
      const copy: MutableBlock = { ...block };
      this.blocks.set(copy.id, copy);
      this.remaining.add(copy.id);
      const cell = cellKey(copy);
      const stack = this.stacks.get(cell);
      if (stack) {
        stack.push(copy);
      } else {
        this.stacks.set(cell, [copy]);
      }
    }
    for (const stack of this.stacks.values()) {
      stack.sort((a, b) => a.layer - b.layer);
    }
  }

  get status(): GameStatus {
    return this.statusValue;
  }

  get tray(): readonly TraySlot[] {
    return this.traySlots;
  }

  get capacity(): number {
    return this.capacityValue;
  }

  get moves(): number {
    return this.movesValue;
  }

  get matched(): number {
    return this.matchedValue;
  }

  get remainingCount(): number {
    return this.remaining.size;
  }

  get isTrayFull(): boolean {
    return this.traySlots.length >= this.capacityValue;
  }

  /** 棋盘剩余方块的图案数量分布（洗牌前后应保持一致） */
  getPatternCounts(): Map<number, number> {
    const counts = new Map<number, number>();
    for (const id of this.remaining) {
      const block = this.blocks.get(id) as MutableBlock;
      counts.set(block.pattern, (counts.get(block.pattern) ?? 0) + 1);
    }
    return counts;
  }

  /** 取某个未取走方块当前的图案；方块不存在或已入槽时返回 null（洗牌后重绘用） */
  patternOf(blockId: string): number | null {
    if (!this.remaining.has(blockId)) {
      return null;
    }
    return this.blocks.get(blockId)?.pattern ?? null;
  }

  /** 是否可点击：方块仍存在，且是所在格最上层 */
  isClickable(blockId: string): boolean {
    if (!this.remaining.has(blockId)) {
      return false;
    }
    const block = this.blocks.get(blockId);
    if (!block) {
      return false;
    }
    const stack = this.stacks.get(cellKey(block));
    return stack !== undefined && stack.length > 0 && (stack[stack.length - 1] as MutableBlock).id === blockId;
  }

  click(blockId: string): ClickResult {
    if (this.statusValue !== 'playing') {
      return { accepted: false, reason: 'not_playing', events: [] };
    }
    const block = this.blocks.get(blockId);
    if (!block || !this.remaining.has(blockId)) {
      return { accepted: false, reason: 'not_found', events: [] };
    }
    if (!this.isClickable(blockId)) {
      return { accepted: false, reason: 'blocked', events: [] };
    }

    const events: GameEvent[] = [];
    this.remaining.delete(blockId);
    const stack = this.stacks.get(cellKey(block));
    if (stack) {
      stack.pop();
    }

    this.traySlots.push({ blockId, pattern: block.pattern });
    this.traySlots.sort((a, b) => a.pattern - b.pattern);
    this.movesValue += 1;
    events.push({ type: 'pick', blockId, pattern: block.pattern, traySize: this.traySlots.length });

    let matched = true;
    while (matched) {
      matched = false;
      const pattern = findCompletePattern(this.traySlots);
      if (pattern === null) {
        break;
      }
      const matchedIds: string[] = [];
      for (let i = this.traySlots.length - 1; i >= 0 && matchedIds.length < 3; i -= 1) {
        const slot = this.traySlots[i] as TraySlot;
        if (slot.pattern === pattern) {
          matchedIds.push(slot.blockId);
          this.traySlots.splice(i, 1);
        }
      }
      this.matchedValue += 1;
      events.push({ type: 'match', pattern, blockIds: matchedIds });
      matched = true;
    }

    if (this.remaining.size === 0 && this.traySlots.length === 0) {
      this.statusValue = 'won';
      events.push({ type: 'win' });
    } else if (this.traySlots.length >= this.capacityValue) {
      this.statusValue = 'lost';
      events.push({ type: 'lose', reason: 'tray_full' });
    }

    return { accepted: true, events };
  }

  /** 失败复活：清掉收纳槽中 3 格，回到进行中；单局次数由外层广告策略控制 */
  revive(clearCount = 3): ReviveResult {
    if (this.statusValue !== 'lost') {
      return { ok: false, cleared: [], events: [] };
    }
    const cleared: string[] = [];
    const removeCount = Math.min(clearCount, this.traySlots.length);
    for (let i = 0; i < removeCount; i += 1) {
      const slot = this.traySlots.pop();
      if (slot) {
        cleared.push(slot.blockId);
      }
    }
    this.statusValue = 'playing';
    const events: GameEvent[] = [{ type: 'revive', cleared, traySize: this.traySlots.length }];
    return { ok: true, cleared, events };
  }

  /** 洗牌：只打乱未取走方块的图案，图案数量分布保持不变 */
  shufflePatterns(seed?: number): ShuffleResult {
    if (this.statusValue !== 'playing') {
      return { moved: 0, events: [] };
    }
    const ids = [...this.remaining];
    if (ids.length < 2) {
      return { moved: 0, events: [] };
    }
    const patterns = ids.map((id) => (this.blocks.get(id) as MutableBlock).pattern);
    const rng = createRng(seed ?? this.level.seed + this.movesValue * 977 + 13);
    const shuffled = rng.shuffle(patterns);
    ids.forEach((id, index) => {
      const block = this.blocks.get(id) as MutableBlock;
      block.pattern = shuffled[index] as number;
    });
    return { moved: ids.length, events: [{ type: 'shuffle', moved: ids.length }] };
  }

  /** 临时 +N 槽位，持续到本局结束；单局次数由外层广告策略控制 */
  addSlots(count = 3): number {
    this.capacityValue += count;
    return this.capacityValue;
  }
}

function cellKey(block: Pick<BlockDef, 'row' | 'col'>): string {
  return `${block.row}:${block.col}`;
}

function findCompletePattern(slots: readonly TraySlot[]): number | null {
  const counts = new Map<number, number>();
  for (const slot of slots) {
    counts.set(slot.pattern, (counts.get(slot.pattern) ?? 0) + 1);
  }
  for (const [pattern, count] of counts) {
    if (count >= 3) {
      return pattern;
    }
  }
  return null;
}
