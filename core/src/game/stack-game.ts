/**
 * 叠宝石核心对局状态机（纯 TS，无引擎/平台依赖）。
 *
 * 规则以《玩法规格补充说明 v1.1》为准：
 * - 点击当帧先完成规则结算，返回的事件只用于驱动表现层动画；
 * - 收纳槽 7 格（+3 广告增益后 10 格，本局永久、不可叠加）；
 * - 单次入槽判定顺序固定：三消 → 清场通关 → 槽满失败；
 * - 移除类操作（复活、撤回、移出、洗牌、+3 槽）永不触发失败判定；
 * - 复活按「数量最多 → 并列取最早入槽」清 3 格，不触发三消；
 * - 撤回：退回仍在槽内、入槽最晚的 1 个，本局 ≤3 次；
 * - 移出：把槽内数量最多图案的全部方块（恒为 2 个）搬回场上新顶层，本局 ≤1 次；
 * - 洗牌：道具与广告两个来源合计 ≤2 次/局；
 * - 连击：相邻两次消除间隔 ≤4s 记为连续，累计 3 次即 3 连击（用于星级）。
 */
import { createRng } from '../level/rng';
import type { BlockDef, LevelConfig } from '../level/schema';

export type GameStatus = 'playing' | 'won' | 'lost';
export type ClickRejectReason = 'not_playing' | 'not_found' | 'blocked' | 'tray_full';
export type LoseReason = 'tray_full' | 'invalid_state';
export type ItemRejectReason = 'empty' | 'limit' | 'unavailable';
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
  | { readonly type: 'remove'; readonly blockIds: readonly string[]; readonly pattern: number }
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
  readonly reason?: ItemRejectReason;
  readonly events: readonly GameEvent[];
}

export interface RemoveResult {
  readonly ok: boolean;
  readonly blockIds: readonly string[];
  readonly pattern?: number;
  readonly reason?: ItemRejectReason;
  readonly events: readonly GameEvent[];
}

export interface ShuffleResult {
  readonly ok: boolean;
  readonly moved: number;
  readonly reason?: ItemRejectReason;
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
export const MAX_UNDO_PER_RUN = 3;
export const MAX_REMOVE_PER_RUN = 1;
export const MAX_SHUFFLE_PER_RUN = 2;
/** 连击判定：相邻两次消除间隔上限（毫秒） */
export const COMBO_WINDOW_MS = 4000;
/** 达成 3 连击所需的连续消除次数 */
export const COMBO_TARGET = 3;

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

  private undoUsedValue = 0;
  private removeUsedValue = 0;
  private shuffleUsedValue = 0;
  private revivedValue = false;
  private reviveUsedValue = 0;
  private comboValue = 0;
  private maxComboValue = 0;
  private lastMatchAt: number | null = null;
  /** 本局各图案的消除数（图鉴累计用，复活/移出不计） */
  private readonly patternClears = new Map<number, number>();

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

  get undoUsed(): number {
    return this.undoUsedValue;
  }

  get removeUsed(): number {
    return this.removeUsedValue;
  }

  get shuffleUsed(): number {
    return this.shuffleUsedValue;
  }

  /** 本局是否使用过复活（复活后最高 1★） */
  get revived(): boolean {
    return this.revivedValue;
  }

  /** 本局已使用的复活次数（上限 1，core 内自校验） */
  get reviveUsed(): number {
    return this.reviveUsedValue;
  }

  /** 当前连击链路长度 */
  /** 本局各图案已消除数量（只读，供图鉴结算） */
  get patternClearCounts(): ReadonlyMap<number, number> {
    return this.patternClears;
  }

  get combo(): number {
    return this.comboValue;
  }

  /** 本局达成过的最大连击 */
  get maxCombo(): number {
    return this.maxComboValue;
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

  /** 取某个未取走方块的当前坐标（复活的撤回、移出搬回后都会变化） */
  placementOf(blockId: string): { layer: number; row: number; col: number } | null {
    if (!this.remaining.has(blockId)) {
      return null;
    }
    const block = this.blocks.get(blockId);
    return block ? { layer: block.layer, row: block.row, col: block.col } : null;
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

  /** @param now 当前时间戳（毫秒），用于连击判定；测试可注入 */
  click(blockId: string, now: number = Date.now()): ClickResult {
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
      this.patternClears.set(pattern, (this.patternClears.get(pattern) ?? 0) + matchedIds.length);
      this.recordMatch(now);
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
   * 复活后本局最高 1★（revived 标记供星级判定使用）。
   */
  revive(clearCount = REVIVE_CLEAR_COUNT): ReviveResult {
    if (this.statusValue !== 'lost' || this.reviveUsedValue >= 1) {
      return { ok: false, cleared: [], events: [] };
    }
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
    this.revivedValue = true;
    this.reviveUsedValue += 1;
    const events: GameEvent[] = [{ type: 'revive', cleared, traySize: this.traySlots.length }];
    return { ok: true, cleared, events };
  }

  /**
   * 撤回：退回「仍在槽内、入槽最晚」的 1 个方块，恢复原层与原遮挡；
   * 已消除的方块不回溯；本局 ≤3 次。
   */
  undoLastPick(): UndoResult {
    if (this.statusValue !== 'playing') {
      return { ok: false, reason: 'unavailable', events: [] };
    }
    if (this.undoUsedValue >= MAX_UNDO_PER_RUN) {
      return { ok: false, reason: 'limit', events: [] };
    }
    if (this.traySlots.length === 0) {
      return { ok: false, reason: 'empty', events: [] };
    }
    let index = 0;
    for (let i = 1; i < this.traySlots.length; i += 1) {
      if ((this.traySlots[i] as TraySlot).seq > (this.traySlots[index] as TraySlot).seq) {
        index = i;
      }
    }
    const [slot] = this.traySlots.splice(index, 1);
    if (!slot) {
      return { ok: false, reason: 'empty', events: [] };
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
    this.undoUsedValue += 1;
    this.sortTray();
    return { ok: true, blockId: slot.blockId, events: [{ type: 'undo', blockId: slot.blockId }] };
  }

  /**
   * 移出：取槽内数量最多的图案（并列取更早入槽），把该图案在槽内的全部方块
   * （因 3 个即消，恒为 2 个）搬回场上最高层之上新开的一层，可立即再点；
   * 槽内每种图案都只有 1 个时不可用；本局 ≤1 次。
   */
  removeFromTray(): RemoveResult {
    if (this.statusValue !== 'playing') {
      return { ok: false, blockIds: [], reason: 'unavailable', events: [] };
    }
    if (this.removeUsedValue >= MAX_REMOVE_PER_RUN) {
      return { ok: false, blockIds: [], reason: 'limit', events: [] };
    }
    const pattern = pickRevivePattern(this.traySlots);
    const candidates = this.traySlots.filter((slot) => slot.pattern === pattern);
    if (candidates.length < 2) {
      return { ok: false, blockIds: [], reason: 'unavailable', events: [] };
    }

    const blockIds = candidates.map((slot) => slot.blockId);
    for (const slot of candidates) {
      const index = this.traySlots.findIndex((item) => item.blockId === slot.blockId);
      if (index >= 0) {
        this.traySlots.splice(index, 1);
      }
    }
    this.sortTray();
    this.placeBack(blockIds);
    this.removeUsedValue += 1;
    return {
      ok: true,
      blockIds,
      pattern,
      events: [{ type: 'remove', blockIds, pattern }],
    };
  }

  /** 洗牌：只打乱未取走方块的图案，数量分布不变；道具 + 广告合计 ≤2 次/局 */
  shufflePatterns(seed?: number): ShuffleResult {
    if (this.statusValue !== 'playing') {
      return { ok: false, moved: 0, reason: 'unavailable', events: [] };
    }
    if (this.shuffleUsedValue >= MAX_SHUFFLE_PER_RUN) {
      return { ok: false, moved: 0, reason: 'limit', events: [] };
    }
    const ids = [...this.remaining];
    if (ids.length < 2) {
      return { ok: false, moved: 0, reason: 'unavailable', events: [] };
    }
    const patterns = ids.map((id) => (this.blocks.get(id) as MutableBlock).pattern);
    const rng = createRng(seed ?? this.level.seed + this.movesValue * 977 + 13);
    const shuffled = rng.shuffle(patterns);
    ids.forEach((id, index) => {
      const block = this.blocks.get(id) as MutableBlock;
      block.pattern = shuffled[index] as number;
    });
    this.shuffleUsedValue += 1;
    return { ok: true, moved: ids.length, events: [{ type: 'shuffle', moved: ids.length }] };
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

  /** 连击：相邻消除间隔 ≤4s 记为连续，记录本局最大连击 */
  private recordMatch(now: number): void {
    if (this.lastMatchAt !== null && now - this.lastMatchAt <= COMBO_WINDOW_MS) {
      this.comboValue += 1;
    } else {
      this.comboValue = 1;
    }
    this.lastMatchAt = now;
    this.maxComboValue = Math.max(this.maxComboValue, this.comboValue);
  }

  /**
   * 把方块搬回场上：新顶层、居中并排、互不遮挡。
   * 优先落到空网格（不压住任何已有方块）；空网格不足时退化为居中并排的新顶层。
   */
  private placeBack(blockIds: readonly string[]): void {
    let topLayer = 0;
    for (const block of this.blocks.values()) {
      if (this.remaining.has(block.id)) {
        topLayer = Math.max(topLayer, block.layer);
      }
    }
    const layer = topLayer + 1;
    const centerRow = (this.level.rows - 1) / 2;
    const centerCol = (this.level.cols - 1) / 2;

    const emptyCells: Array<{ row: number; col: number }> = [];
    for (let row = 0; row < this.level.rows; row += 1) {
      for (let col = 0; col < this.level.cols; col += 1) {
        if (!this.stacks.has(`${row}:${col}`)) {
          emptyCells.push({ row, col });
        }
      }
    }
    emptyCells.sort(
      (a, b) =>
        Math.abs(a.row - centerRow) + Math.abs(a.col - centerCol) - (Math.abs(b.row - centerRow) + Math.abs(b.col - centerCol)),
    );

    const startCol = Math.max(0, Math.floor((this.level.cols - blockIds.length) / 2));
    blockIds.forEach((id, offset) => {
      const block = this.blocks.get(id);
      if (!block) {
        return;
      }
      const slot = emptyCells[offset];
      block.layer = layer;
      block.row = slot ? slot.row : Math.floor(centerRow);
      block.col = slot ? slot.col : Math.min(this.level.cols - 1, startCol + offset);
      this.remaining.add(id);
      const key = cellKey(block);
      const stack = this.stacks.get(key) ?? [];
      stack.push(block);
      stack.sort((a, b) => a.layer - b.layer);
      this.stacks.set(key, stack);
    });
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

/** 选图案：数量最多；并列时按该图案最早入槽序号更小者（复活与移出共用） */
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
