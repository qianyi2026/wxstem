/**
 * 叠宝石核心对局状态机（纯 TS，无引擎/平台依赖）。
 *
 * 规则口径以《玩法规格补充说明 v1.0》为准：
 * - 点击当帧先完成规则结算，返回的事件只用于驱动表现层动画；
 * - 收纳槽最多 7 格（+3 增益后 10 格，本局永久、不可叠加）；
 * - 同图案满 3 个立即消除；
 * - 单次入槽后的判定顺序固定：先三消 → 再清场通关 → 最后判失败；
 * - 移除类操作（复活、撤回、移出、洗牌）永不触发失败判定；
 * - 复活按「图案数量最多 → 并列取最早入槽」逐格移除 3 个，不触发三消。
 */
import { createRng } from '../level/rng';
import type { BlockDef, LevelConfig } from '../level/schema';

export type GameStatus = 'playing' | 'won' | 'lost';
export type ClickRejectReason = 'not_playing' | 'not_found' | 'blocked' | 'tray_full';
export type LoseReason = 'tray_full' | 'invalid_state';
export type BoostKind = 'shuffle' | 'extra_slots';

export interface TraySlot {
  readonly blockId: string;
  readonly pattern: number;
  /** 入槽序号，用于「图案首次入槽顺序」与并列取更早入槽 */
  readonly seq: number;
}

export type GameEvent =
  | { readonly type: 'pick'; readonly blockId: string; readonly pattern: number; readonly traySize: number }
  | { readonly type: 'match'; readonly pattern: number; readonly blockIds: readonly string[] }
  | { readonly type: 'win' }
  | { readonly type: 'lose'; readonly reason: LoseReason }
  | { readonly type: 'revive'; readonly cleared: readonly string[]; readonly traySize: number }
  | { readonly type: 'undo'; readonly blockId: string }
  | { readonly type: 'remove'; readonly blockId: string; readonly pattern: number }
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

export interface UndoResult {
  readonly ok: boolean;
  readonly blockId?: string;
  readonly events: readonly GameEvent[];
}

export interface RemoveResult {
  readonly ok: boolean;
  readonly blockId?: string;
  readonly pattern?: number;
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

export const BASE_SLOTS = 7;
export const MAX_SLOTS = 10;
export const REVIVE_CLEAR_COUNT = 3;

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
  private seqValue = 0;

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

  /** 本局是否已享受 +3 槽增益（上限恒为 10，不可叠加） */
  get slotBoostApplied(): boolean {
    return this.capacityValue > BASE_SLOTS;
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

    this.traySlots.push({ blockId, pattern: block.pattern, seq: this.seqValue });
    this.seqValue += 1;
    this.sortTray();
    this.movesValue += 1;
    events.push({ type: 'pick', blockId, pattern: block.pattern, traySize: this.traySlots.length });

    // ① 三消（可能连锁）
    let matched = true;
    while (matched) {
      matched = false;
      const pattern = findCompletePattern(this.traySlots);
      if (pattern === null) {
        break;
      }
      const matchedIds = this.takeSlotsOf(pattern, 3).map((slot) => slot.blockId);
      this.matchedValue += 1;
      events.push({ type: 'match', pattern, blockIds: matchedIds });
      matched = true;
    }

    // ② 清场通关 ③ 槽满失败（顺序不可调换）
    if (this.remaining.size === 0) {
      if (this.traySlots.length === 0) {
        this.statusValue = 'won';
        events.push({ type: 'win' });
      } else {
        // 理论上不可能：图案数量配置非法（S1），按失败结束，避免卡死
        this.statusValue = 'lost';
        events.push({ type: 'lose', reason: 'invalid_state' });
      }
    } else if (this.traySlots.length >= this.capacityValue) {
      this.statusValue = 'lost';
      events.push({ type: 'lose', reason: 'tray_full' });
    }

    return { accepted: true, events };
  }

  /**
   * 失败复活：按 Q-01 固定算法清 3 格，不触发三消、不发金币、不重判失败。
   * 1. 统计槽内每种图案数量；
   * 2. 取数量最多的图案，并列时取「该图案最早入槽序」更靠前的；
   * 3. 移除该图案中最早入槽的 1 个；
   * 4. 重复直到移除 clearCount 个。
   */
  revive(clearCount = REVIVE_CLEAR_COUNT): ReviveResult {
    if (this.statusValue !== 'lost') {
      return { ok: false, cleared: [], events: [] };
    }
    // 异常兜底：槽内不足 3 个，清空并结束本局（正常流程不会出现）
    if (this.traySlots.length < clearCount) {
      const cleared = this.traySlots.splice(0).map((slot) => slot.blockId);
      return { ok: false, cleared, events: [] };
    }

    const cleared: string[] = [];
    while (cleared.length < clearCount && this.traySlots.length > 0) {
      const pattern = pickRevivePattern(this.traySlots);
      const index = this.traySlots.findIndex((slot) => slot.pattern === pattern);
      if (index < 0) {
        break;
      }
      const [slot] = this.traySlots.splice(index, 1);
      if (slot) {
        cleared.push(slot.blockId);
      }
    }
    this.sortTray();
    this.statusValue = 'playing';
    const events: GameEvent[] = [{ type: 'revive', cleared, traySize: this.traySlots.length }];
    return { ok: true, cleared, events };
  }

  /** 撤回：把最近一次入槽的方块放回原格；不做三消/失败判定 */
  undoLastPick(): UndoResult {
    if (this.statusValue !== 'playing' || this.traySlots.length === 0) {
      return { ok: false, events: [] };
    }
    let index = 0;
    for (let i = 1; i < this.traySlots.length; i += 1) {
      if ((this.traySlots[i] as TraySlot).seq > (this.traySlots[index] as TraySlot).seq) {
        index = i;
      }
    }
    const [slot] = this.traySlots.splice(index, 1);
    if (!slot) {
      return { ok: false, events: [] };
    }
    const block = this.blocks.get(slot.blockId);
    if (block) {
      this.remaining.add(block.id);
      const stack = this.stacks.get(cellKey(block));
      if (stack) {
        stack.push(block);
        stack.sort((a, b) => a.layer - b.layer);
      } else {
        this.stacks.set(cellKey(block), [block]);
      }
    }
    this.sortTray();
    return { ok: true, blockId: slot.blockId, events: [{ type: 'undo', blockId: slot.blockId }] };
  }

  /** 移出：销毁最早入槽的 1 个方块腾出空间；不触发三消、不判失败 */
  removeFromTray(): RemoveResult {
    if (this.statusValue !== 'playing' || this.traySlots.length === 0) {
      return { ok: false, events: [] };
    }
    const [slot] = this.traySlots.splice(0, 1);
    if (!slot) {
      return { ok: false, events: [] };
    }
    this.sortTray();
    return {
      ok: true,
      blockId: slot.blockId,
      pattern: slot.pattern,
      events: [{ type: 'remove', blockId: slot.blockId, pattern: slot.pattern }],
    };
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

  /** +N 槽位：本局永久有效、不可叠加，上限恒为 10；返回新的上限 */
  addSlots(count = 3): number {
    this.capacityValue = Math.min(MAX_SLOTS, this.capacityValue + count);
    return this.capacityValue;
  }

  /** 槽内图案按「图案首次入槽顺序」聚合，组内按入槽顺序排列 */
  private sortTray(): void {
    const firstSeq = new Map<number, number>();
    for (const slot of this.traySlots) {
      const current = firstSeq.get(slot.pattern);
      if (current === undefined || slot.seq < current) {
        firstSeq.set(slot.pattern, slot.seq);
      }
    }
    this.traySlots.sort((a, b) => {
      const fa = firstSeq.get(a.pattern) as number;
      const fb = firstSeq.get(b.pattern) as number;
      return fa - fb || a.seq - b.seq;
    });
  }

  private takeSlotsOf(pattern: number, count: number): TraySlot[] {
    const taken: TraySlot[] = [];
    for (let i = 0; i < this.traySlots.length && taken.length < count; ) {
      const slot = this.traySlots[i] as TraySlot;
      if (slot.pattern === pattern) {
        taken.push(slot);
        this.traySlots.splice(i, 1);
      } else {
        i += 1;
      }
    }
    return taken;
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

/** 复活选图案：数量最多；并列时按该图案最早入槽序号更小者 */
function pickRevivePattern(slots: readonly TraySlot[]): number {
  const counts = new Map<number, number>();
  const firstSeq = new Map<number, number>();
  for (const slot of slots) {
    counts.set(slot.pattern, (counts.get(slot.pattern) ?? 0) + 1);
    const current = firstSeq.get(slot.pattern);
    if (current === undefined || slot.seq < current) {
      firstSeq.set(slot.pattern, slot.seq);
    }
  }
  let best = -1;
  let bestCount = -1;
  let bestSeq = Number.POSITIVE_INFINITY;
  for (const [pattern, count] of counts) {
    const seq = firstSeq.get(pattern) as number;
    if (count > bestCount || (count === bestCount && seq < bestSeq)) {
      best = pattern;
      bestCount = count;
      bestSeq = seq;
    }
  }
  return best;
}
