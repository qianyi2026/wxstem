import { _decorator, Component, Graphics, JsonAsset, Label, Node, UIOpacity, director, resources, tween, Vec3 } from 'cc';
import {
  DEFAULT_AD_RULES,
  MAX_REMOVE_PER_RUN,
  MAX_SHUFFLE_PER_RUN,
  MAX_UNDO_PER_RUN,
  ActionLock,
  shouldConfirmLeave,
  degradeCost,
  evaluateAd,
  itemCount,
} from '../generated/core/index';
import type { ClickResult, GameEvent, LevelConfig, RewardPlacement, StackGame, TraySlot } from '../generated/core/index';
import { GameContext } from '../app/GameContext';
import { Feedback } from '../app/Feedback';
import { SceneRoutes } from '../app/SceneRoutes';
import { renderPattern } from '../ui/PatternArt';
import { playMatchFx, preloadMatchFx } from '../ui/MatchFx';
import { openAdMask } from '../ui/AdMask';
import { showConfirm } from '../ui/ConfirmDialog';
import {
  COLORS,
  canvasRoot,
  clearChildren,
  makeBackground,
  makeButton,
  makeLabel,
  makeNode,
  makeRect,
} from '../ui/UiKit';

const { ccclass } = _decorator;

const BOARD_SIZE = 84;
const BOARD_STEP = 92;
const TRAY_Y = -430;
const BOOST_Y = -528;
const TOOL_Y = -608;

/**
 * 局内页：分层棋盘 + 7 格收纳槽（+3 后 10 格）+ 三消。
 *
 * - 点击当帧先调用 StackGame.click() 完成规则结算，返回事件只驱动动画；
 * - 判定顺序由 core 固定为「三消 → 清场通关 → 失败」，页面不重复判断；
 * - 失败后进结算页（一页两态），复活由结算页发起并回到本页继续；
 * - 首次进入第 1 关播放三步不阻断新手引导。
 */
@ccclass('GamePage')
export class GamePage extends Component {
  private game: StackGame | null = null;
  private level: LevelConfig | null = null;
  private levelIndex = 1;
  private blockNodes = new Map<string, Node>();
  private trayLayer: Node | null = null;
  private boostLayer: Node | null = null;
  private toolLayer: Node | null = null;
  private hud: Label | null = null;
  private tutorialLayer: Node | null = null;
  private tutorialStep = 0;
  private lastTray: readonly TraySlot[] = [];
  private busy = false;
  /** 道具/广告操作节流：同帧重复点击只生效一次（R2 D-17） */
  private readonly actionLock = new ActionLock();
  /** 广告遮罩是否已打开，防止重复点击叠层 */
  private adMaskOpen = false;

  private traySlotSize = 64;
  private trayStep = 72;
  private trayStartX = 0;

  start(): void {
    const root = canvasRoot();
    makeBackground(root);
    preloadMatchFx();
    const ctx = GameContext.instance;

    // 关键节点写入失败的一次性提示（复活/扣费后回到局内）与补写重试（R3 / R4）
    const saveNotice = ctx.takeSaveNotice();
    if (saveNotice) {
      this.scheduleOnce(() => this.flash(saveNotice), 0.5);
    }
    if (ctx.pendingSave) {
      void ctx.persist().then((saved) => {
        if (!saved && !saveNotice) {
          this.scheduleOnce(() => this.flash('存档保存失败，已保留，稍后自动重试'), 0.5);
        }
      });
    }

    if (ctx.resumeRequested && ctx.game && ctx.currentLevel) {
      ctx.resumeRequested = false;
      this.level = ctx.currentLevel;
      this.levelIndex = ctx.currentLevelIndex;
      this.game = ctx.game;
      this.begin();
      return;
    }

    const path = `configs/levels/level-${String(ctx.currentLevelIndex).padStart(3, '0')}`;
    resources.load(path, JsonAsset, (err, asset) => {
      if (err || !asset) {
        makeLabel(root, '关卡配置加载失败，请先执行 npm run sync', 26, COLORS.danger, 0, 0);
        return;
      }
      const level = asset.json as LevelConfig;
      ctx.startRun(level, ctx.currentLevelIndex);
      this.level = level;
      this.levelIndex = ctx.currentLevelIndex;
      this.game = ctx.game;
      this.begin();
    });
  }

  private begin(): void {
    const ctx = GameContext.instance;
    const root = canvasRoot();
    if (!this.game || !this.level) {
      return;
    }
    ctx.analytics.track('level_start', {
      level: this.levelIndex,
      blocks: this.level.blocks.length,
      patterns: this.level.patternCount,
    });

    makeButton(root, '返回', 110, 56, -290, 590, () => this.leaveToHome(), COLORS.muted);
    makeLabel(root, this.level.name, 34, COLORS.primaryDark, 0, 590);
    this.hud = makeLabel(root, '', 24, COLORS.text, 0, 540);

    this.buildBoard(root);
    this.trayLayer = makeNode(root, 'tray', 720, 150, 0, TRAY_Y);
    this.boostLayer = makeNode(root, 'boosts', 720, 120, 0, BOOST_Y);
    this.toolLayer = makeNode(root, 'tools', 720, 80, 0, TOOL_Y);
    this.lastTray = [];
    this.refreshHud();
    this.renderTray(false);
    this.renderBoosts();
    this.renderTools();
    this.startTutorialIfNeeded();
  }

  private leaveToHome(): void {
    Feedback.tap();
    if (this.game && shouldConfirmLeave(this.game.status)) {
      showConfirm({
        title: '退出本局？',
        message: '退出将丢失本局进度，已消除的方块不会保留',
        confirmLabel: '退出并返回首页',
        cancelLabel: '继续游戏',
        onConfirm: () => director.loadScene(SceneRoutes.home),
      });
      return;
    }
    director.loadScene(SceneRoutes.home);
  }

  /** 只重建未取走的方块（复活/洗牌后重绘也走这里） */
  private buildBoard(root: Node): void {
    if (!this.level || !this.game) {
      return;
    }
    const originX = -((this.level.cols - 1) * BOARD_STEP) / 2;
    const originY = ((this.level.rows - 1) * BOARD_STEP) / 2;
    const blocks = [...this.level.blocks].sort((a, b) => a.layer - b.layer);

    for (const block of blocks) {
      const pattern = this.game.patternOf(block.id);
      const placement = this.game.placementOf(block.id);
      if (pattern === null || !placement) {
        continue;
      }
      const x = originX + placement.col * BOARD_STEP + placement.layer * 18;
      const y = originY - placement.row * BOARD_STEP + placement.layer * 18 + 150;
      const node = makeNode(root, block.id, BOARD_SIZE, BOARD_SIZE, x, y);
      renderPattern(node, pattern, BOARD_SIZE);
      node.on(Node.EventType.TOUCH_END, () => this.onBlockTap(block.id), node);
      this.blockNodes.set(block.id, node);
    }
  }

  private onBlockTap(blockId: string): void {
    if (!this.game || this.busy) {
      return;
    }
    const before = this.game.tray.slice();
    const result: ClickResult = this.game.click(blockId);
    if (!result.accepted) {
      return;
    }
    // 规则已经结算，以下只做表现
    this.busy = true;
    this.lastTray = before;
    this.playPickAnimation(blockId);
    this.playEvents(result.events);
    this.refreshHud();

    const matched = result.events.some((event) => event.type === 'match');
    this.scheduleOnce(() => {
      this.renderTray(!matched);
      this.busy = false;
      this.advanceTutorial(result);
    }, matched ? 0.24 : 0.12);

    if (this.game.status === 'won') {
      this.scheduleOnce(() => void this.handleWin(), 0.75);
    } else if (this.game.status === 'lost') {
      this.scheduleOnce(() => this.handleLose(), 0.6);
    }
  }

  /** 表现层：入槽音效、消除爆点与震动 */
  private playEvents(events: readonly GameEvent[]): void {
    for (const event of events) {
      if (event.type === 'pick') {
        Feedback.play('pick');
      } else if (event.type === 'match') {
        Feedback.play('match');
        Feedback.vibrate();
        this.playMatchBurst(event.blockIds);
      }
    }
  }

  /** 消除：优先播正式帧特效，缺素材时回退图案残影 */
  private playMatchBurst(blockIds: readonly string[]): void {
    if (!this.trayLayer) {
      return;
    }
    for (const blockId of blockIds) {
      const index = this.lastTray.findIndex((slot) => slot.blockId === blockId);
      if (index < 0) {
        continue;
      }
      const x = this.slotX(index);
      if (playMatchFx(this.trayLayer, x, 0, this.traySlotSize)) {
        continue;
      }
      const ghost = makeNode(this.trayLayer, `burst-${blockId}`, this.traySlotSize, this.traySlotSize, x, 0);
      renderPattern(ghost, (this.lastTray[index] as TraySlot).pattern, this.traySlotSize);
      const opacity = ghost.addComponent(UIOpacity);
      tween(ghost)
        .to(0.18, { scale: new Vec3(1.5, 1.5, 1) })
        .call(() => ghost.destroy())
        .start();
      tween(opacity).to(0.18, { opacity: 0 }).start();
    }
  }

  private playPickAnimation(blockId: string): void {
    const node = this.blockNodes.get(blockId);
    if (!node) {
      return;
    }
    this.blockNodes.delete(blockId);
    const capacity = this.game ? this.game.capacity : 7;
    const trayIndex = this.game ? this.game.tray.findIndex((slot) => slot.blockId === blockId) : -1;
    const targetIndex = trayIndex >= 0 ? trayIndex : Math.max(0, Math.min(this.game ? this.game.tray.length : 0, capacity) - 1);
    const target = new Vec3(this.slotX(targetIndex), TRAY_Y, 0);
    tween(node)
      .to(0.16, { position: target, scale: new Vec3(0.45, 0.45, 1) })
      .call(() => node.destroy())
      .start();
  }

  private refreshHud(): void {
    if (!this.game || !this.hud) {
      return;
    }
    this.hud.string = `剩余 ${this.game.remainingCount}  |  步数 ${this.game.moves}  |  槽位 ${this.game.tray.length}/${this.game.capacity}`;
  }

  private slotX(index: number): number {
    return this.trayStartX + index * this.trayStep;
  }

  private renderTray(animate: boolean): void {
    if (!this.game || !this.trayLayer) {
      return;
    }
    clearChildren(this.trayLayer);
    const capacity = this.game.capacity;
    this.traySlotSize = capacity > 8 ? 54 : 64;
    this.trayStep = capacity > 8 ? 62 : 72;
    this.trayStartX = -((capacity - 1) * this.trayStep) / 2;

    for (let i = 0; i < capacity; i += 1) {
      const x = this.slotX(i);
      makeRect(this.trayLayer, `slot-${i}`, this.traySlotSize, this.traySlotSize, x, 0, COLORS.slot, 10);
      const slot = this.game.tray[i];
      if (!slot) {
        continue;
      }
      const holder = makeNode(this.trayLayer, `slot-pattern-${i}`, this.traySlotSize, this.traySlotSize, x, 0);
      renderPattern(holder, slot.pattern, this.traySlotSize * 0.82, 'slot');
      const previous = this.lastTray.find((item) => item.blockId === slot.blockId);
      if (animate && !previous) {
        holder.setScale(0.5, 0.5, 1);
        tween(holder).to(0.14, { scale: new Vec3(1, 1, 1) }).start();
      }
    }
    this.lastTray = this.game.tray.slice();
  }

  private renderBoosts(): void {
    if (!this.boostLayer || !this.game) {
      return;
    }
    clearChildren(this.boostLayer);
    const ctx = GameContext.instance;
    const decision = evaluateAd('boost_shuffle', ctx.runAds, ctx.dailyAds, ctx.today);
    const left = Math.max(0, DEFAULT_AD_RULES.boostPerRun - ctx.runAds.boost);
    const exhausted = decision.reason === 'run_total_limit' || decision.reason === 'placement_limit';
    const dailyOut = decision.reason === 'daily_limit';
    const canAd = ctx.canShowAd('boost_shuffle') && decision.allowed;
    const shuffleCost = degradeCost('boost_shuffle');
    const slotsCost = degradeCost('boost_slots');
    const shuffleTickets = itemCount(ctx.saveData, 'shuffle');
    const shuffleLimitReached = this.game.shuffleUsed >= MAX_SHUFFLE_PER_RUN;

    let shuffleLabel: string;
    let shuffleEnabled: boolean;
    if (shuffleLimitReached) {
      shuffleLabel = `洗牌已用 ${this.game.shuffleUsed}/2`;
      shuffleEnabled = false;
    } else if (shuffleTickets > 0) {
      shuffleLabel = `洗牌券 ×${shuffleTickets}`;
      shuffleEnabled = true;
    } else if (canAd) {
      shuffleLabel = `洗牌广告 (${left}/2)`;
      shuffleEnabled = true;
    } else if (exhausted || dailyOut) {
      shuffleLabel = dailyOut ? '今日广告次数已用完' : '本局次数已用完';
      shuffleEnabled = false;
    } else {
      shuffleLabel = `洗牌 ${shuffleCost} 金币`;
      shuffleEnabled = ctx.saveData.coins >= shuffleCost;
    }
    makeButton(
      this.boostLayer,
      shuffleLabel,
      270,
      64,
      -145,
      0,
      () => void this.useBoost('boost_shuffle'),
      shuffleTickets > 0 ? COLORS.primary : COLORS.primaryDark,
      shuffleEnabled,
    );

    if (!this.game.slotBoostApplied) {
      let slotsLabel: string;
      let slotsEnabled: boolean;
      if (ctx.canShowAd('boost_slots') && decision.allowed) {
        slotsLabel = `+3 槽位 (${left}/2)`;
        slotsEnabled = true;
      } else if (exhausted || dailyOut) {
        slotsLabel = '增益次数已用完';
        slotsEnabled = false;
      } else {
        slotsLabel = `+3 槽位 ${slotsCost} 金币`;
        slotsEnabled = ctx.saveData.coins >= slotsCost;
      }
      makeButton(this.boostLayer, slotsLabel, 270, 64, 145, 0, () => void this.useBoost('boost_slots'), COLORS.primaryDark, slotsEnabled);
      makeLabel(this.boostLayer, `增益剩余 ${left}/2（洗牌道具+广告合计 ${this.game.shuffleUsed}/2，+3 槽仅 1 次）`, 18, COLORS.muted, 0, -42, 680);
    } else {
      makeLabel(this.boostLayer, `槽位上限已提升至 10 格（洗牌已用 ${this.game.shuffleUsed}/2）`, 20, COLORS.muted, 0, 0, 660);
    }
  }

  private renderTools(): void {
    if (!this.toolLayer) {
      return;
    }
    clearChildren(this.toolLayer);
    const ctx = GameContext.instance;
    if (!this.game) {
      return;
    }
    const undoLeft = itemCount(ctx.saveData, 'undo');
    const removeLeft = itemCount(ctx.saveData, 'remove');
    const undoEnabled = undoLeft > 0 && this.game.undoUsed < MAX_UNDO_PER_RUN && this.game.tray.length > 0;
    const removeEnabled = removeLeft > 0 && this.game.removeUsed < MAX_REMOVE_PER_RUN && hasPatternPair(this.game.tray);
    makeButton(this.toolLayer, undoLeft > 0 ? `撤回 ×${undoLeft}` : '撤回 · 数量不足', 200, 56, -110, 0, () => void this.useItem('undo'), COLORS.primaryDark, undoEnabled);
    makeButton(this.toolLayer, removeLeft > 0 ? `移出 ×${removeLeft}` : '移出 · 数量不足', 200, 56, 110, 0, () => void this.useItem('remove'), COLORS.primaryDark, removeEnabled);
    makeLabel(this.toolLayer, `本局上限：撤回 ${this.game.undoUsed}/3 · 移出 ${this.game.removeUsed}/1`, 16, COLORS.muted, 0, -32, 620);
  }

  private async useItem(item: 'undo' | 'remove'): Promise<void> {
    if (!this.actionLock.tryAcquire()) {
      return;
    }
    try {
      await this.useItemInner(item);
    } finally {
      this.actionLock.release();
    }
  }

  private async useItemInner(item: 'undo' | 'remove'): Promise<void> {
    // 动画期间（≤0.3s）点击直接丢弃；库存不足时点击无响应
    if (!this.game || this.game.status !== 'playing' || this.busy) {
      return;
    }
    const ctx = GameContext.instance;
    if (itemCount(ctx.saveData, item) <= 0) {
      return;
    }
    if (item === 'undo') {
      const undone = this.game.undoLastPick();
      if (!undone.ok) {
        this.flash(undone.reason === 'limit' ? '本局撤回已用满 3 次' : '槽内没有可撤回的方块');
        this.renderTools();
        return;
      }
      if (!(await ctx.consumeItem('undo'))) {
        return;
      }
      ctx.markItemUsed();
      if (undone.blockId) {
        this.restoreBlockNode(undone.blockId);
      }
      this.flash('已撤回最近入槽的 1 个');
    } else {
      const removed = this.game.removeFromTray();
      if (!removed.ok) {
        this.flash(removed.reason === 'limit' ? '本局移出已用满 1 次' : '槽内没有可移出的同图案 2 个');
        this.renderTools();
        return;
      }
      if (!(await ctx.consumeItem('remove'))) {
        return;
      }
      ctx.markItemUsed();
      for (const blockId of removed.blockIds) {
        this.restoreBlockNode(blockId);
      }
      this.flash(`已移出 ${removed.blockIds.length} 个到场上顶层`);
    }
    ctx.analytics.track('item_use', { item });
    this.refreshHud();
    this.renderTray(false);
    this.renderTools();
    this.renderBoosts();
  }

  private restoreBlockNode(blockId: string): void {
    if (!this.level || !this.game) {
      return;
    }
    const placement = this.game.placementOf(blockId);
    const pattern = this.game.patternOf(blockId);
    if (!placement || pattern === null) {
      return;
    }
    const existing = this.blockNodes.get(blockId);
    if (existing) {
      existing.destroy();
      this.blockNodes.delete(blockId);
    }
    const originX = -((this.level.cols - 1) * BOARD_STEP) / 2;
    const originY = ((this.level.rows - 1) * BOARD_STEP) / 2;
    const x = originX + placement.col * BOARD_STEP + placement.layer * 18;
    const y = originY - placement.row * BOARD_STEP + placement.layer * 18 + 150;
    const node = makeNode(canvasRoot(), blockId, BOARD_SIZE, BOARD_SIZE, x, y);
    renderPattern(node, pattern, BOARD_SIZE);
    node.on(Node.EventType.TOUCH_END, () => this.onBlockTap(blockId), node);
    this.blockNodes.set(blockId, node);
  }

  private async useBoost(kind: RewardPlacement): Promise<void> {
    if (!this.actionLock.tryAcquire()) {
      return;
    }
    try {
      await this.useBoostInner(kind);
    } finally {
      this.actionLock.release();
    }
  }

  private async useBoostInner(kind: RewardPlacement): Promise<void> {
    const ctx = GameContext.instance;
    if (!this.game || this.game.status !== 'playing' || this.busy) {
      return;
    }
    if (kind === 'boost_shuffle' && this.game.shuffleUsed >= MAX_SHUFFLE_PER_RUN) {
      this.flash('洗牌本局已用满 2 次');
      return;
    }
    if (kind === 'boost_shuffle' && itemCount(ctx.saveData, 'shuffle') > 0) {
      if (!(await ctx.consumeItem('shuffle'))) {
        return;
      }
      ctx.markItemUsed();
      ctx.analytics.track('item_use', { item: 'shuffle' });
      this.applyBoost(kind);
      this.flash('使用洗牌券');
      return;
    }
    if (kind === 'boost_slots' && this.game.slotBoostApplied) {
      this.flash('本局槽位上限已是 10 格');
      return;
    }

    const decision = evaluateAd(kind, ctx.runAds, ctx.dailyAds, ctx.today);
    if (decision.reason === 'daily_limit') {
      this.flash('今日广告次数已用完');
      return;
    }
    if (decision.reason === 'run_total_limit' || decision.reason === 'placement_limit') {
      this.flash('本局次数已用完');
      return;
    }
    if (ctx.canShowAd(kind)) {
      if (this.adMaskOpen) {
        return;
      }
      const cost = degradeCost(kind);
      this.adMaskOpen = true;
      openAdMask({
        placement: kind,
        title: kind === 'boost_shuffle' ? '看视频 · 洗牌' : '看视频 · 槽位 +3',
        desc: kind === 'boost_shuffle' ? '完整观看后重排场上剩余图案' : '完整观看后本局槽位上限提升到 10',
        adUnitId: ctx.adUnitId(kind),
        fallbackCost: cost,
        onWatched: () => {
          this.adMaskOpen = false;
          // 增益立即生效；落盘失败只提示不阻断，下次写入继续尝试（R3 / R4）
          void ctx.recordAd(kind).then(() => {
            const notice = ctx.takeSaveNotice();
            if (notice) {
              this.scheduleOnce(() => this.flash(notice), 1.1);
            }
          });
          this.applyBoost(kind);
          this.flash(kind === 'boost_shuffle' ? '已洗牌' : '槽位 +3（本局有效）');
        },
        fallback: {
          label: `花 ${cost} 金币继续`,
          onSelect: () => {
            this.adMaskOpen = false;
            void this.degradeBoost(kind);
          },
        },
        onClose: () => {
          this.adMaskOpen = false;
        },
      });
      return;
    }
    await this.degradeBoost(kind);
  }

  /** 广告不可用：金币降级（增益 30），不足则提示；落盘失败只提示不回滚（R4 OBS-01） */
  private async degradeBoost(kind: RewardPlacement): Promise<void> {
    const ctx = GameContext.instance;
    const cost = degradeCost(kind);
    if (ctx.saveData.coins < cost) {
      this.flash('广告暂不可用，金币不足');
      return;
    }
    const spend = await ctx.spendCoins(cost);
    if (!spend.ok) {
      return;
    }
    this.applyBoost(kind);
    if (spend.saved) {
      this.flash(`花费 ${cost} 金币`);
      return;
    }
    const notice = ctx.takeSaveNotice() ?? `花费 ${cost} 金币；存档保存失败，稍后自动重试`;
    this.scheduleOnce(() => this.flash(notice), 1.1);
    this.flash(`花费 ${cost} 金币`);
  }

  private applyBoost(kind: RewardPlacement): void {
    if (kind === 'boost_shuffle') {
      this.game?.shufflePatterns();
    } else {
      this.game?.addSlots(3);
    }
    this.redrawBoardPatterns();
    this.refreshHud();
    this.renderTray(false);
    this.renderBoosts();
    this.renderTools();
  }

  private redrawBoardPatterns(): void {
    if (!this.game) {
      return;
    }
    for (const [id, node] of this.blockNodes) {
      const pattern = this.game.patternOf(id);
      if (pattern !== null && node.isValid) {
        renderPattern(node, pattern, BOARD_SIZE);
      }
    }
  }

  private handleLose(): void {
    const ctx = GameContext.instance;
    if (!this.game || !this.level) {
      director.loadScene(SceneRoutes.home);
      return;
    }
    Feedback.play('fail');
    Feedback.vibrate();
    ctx.failRun(this.level, this.levelIndex, this.game.moves);
    director.loadScene(SceneRoutes.result);
  }

  private async handleWin(): Promise<void> {
    const ctx = GameContext.instance;
    if (!this.game || !this.level) {
      return;
    }
    Feedback.play('win');
    ctx.analytics.track('level_win', { level: this.levelIndex, moves: this.game.moves });
    await ctx.finishLevel(this.level, this.levelIndex, this.game.moves);
    director.loadScene(SceneRoutes.result);
  }

  // ---------------- 新手引导（P0，三步不阻断） ----------------

  private startTutorialIfNeeded(): void {
    const ctx = GameContext.instance;
    if (this.levelIndex !== 1 || ctx.saveData.tutorialDone) {
      return;
    }
    this.tutorialStep = 1;
    this.tutorialLayer = makeNode(canvasRoot(), 'tutorial', 720, 1280, 0, 0);
    this.renderTutorial();
    this.scheduleOnce(() => this.showTutorialSkip(), 2);
  }

  private renderTutorial(): void {
    if (!this.tutorialLayer || !this.game) {
      return;
    }
    clearChildren(this.tutorialLayer);
    if (this.tutorialStep === 0) {
      return;
    }
    const targets = this.tutorialTargets();
    for (const id of targets) {
      const node = this.blockNodes.get(id);
      if (!node) {
        continue;
      }
      this.drawTutorialRing(node.position.x, node.position.y);
    }
    const text =
      this.tutorialStep === 1
        ? '点亮方块，把它放进下方收纳槽'
        : this.tutorialStep === 2
          ? '再点两枚同图案，凑满 3 个就能消除'
          : `收纳槽放满 ${this.game?.capacity ?? 7} 个就结束本局`;
    makeLabel(this.tutorialLayer, text, 24, COLORS.primaryDark, 0, -330, 660);
  }

  private drawTutorialRing(x: number, y: number): void {
    if (!this.tutorialLayer) {
      return;
    }
    const ring = makeNode(this.tutorialLayer, 'tutorial-ring', 116, 116, x, y);
    const graphics = ring.addComponent(Graphics);
    graphics.lineWidth = 5;
    graphics.strokeColor = COLORS.gold;
    graphics.circle(0, 0, 56);
    graphics.stroke();
    tween(ring)
      .to(0.5, { scale: new Vec3(1.08, 1.08, 1) })
      .to(0.5, { scale: new Vec3(1, 1, 1) })
      .start();
  }

  /** 步骤 1/2 高亮可点击方块；步骤 3 不需要高亮 */
  private tutorialTargets(): string[] {
    if (!this.game || this.tutorialStep >= 3) {
      return [];
    }
    const clickable: string[] = [];
    for (const [id] of this.blockNodes) {
      if (this.game.isClickable(id)) {
        clickable.push(id);
      }
    }
    if (this.tutorialStep === 1) {
      return clickable.slice(0, 1);
    }
    const pattern = this.game.tray[0]?.pattern;
    if (pattern === undefined) {
      return clickable.slice(0, 2);
    }
    return clickable.filter((id) => this.game?.patternOf(id) === pattern).slice(0, 2);
  }

  private advanceTutorial(result: ClickResult): void {
    if (this.tutorialStep === 0 || !this.game) {
      return;
    }
    const matched = result.events.some((event) => event.type === 'match');
    if (this.tutorialStep === 1 && this.game.tray.length > 0) {
      this.tutorialStep = 2;
      this.renderTutorial();
      return;
    }
    if (this.tutorialStep === 2 && matched) {
      this.tutorialStep = 3;
      this.renderTutorial();
      this.scheduleOnce(() => this.finishTutorial(), 2);
      return;
    }
    this.renderTutorial();
  }

  private showTutorialSkip(): void {
    if (this.tutorialStep === 0 || !this.tutorialLayer) {
      return;
    }
    makeButton(this.tutorialLayer, '跳过', 110, 48, 250, 470, () => this.finishTutorial(), COLORS.muted);
  }

  private finishTutorial(): void {
    const ctx = GameContext.instance;
    if (this.tutorialStep === 0) {
      return;
    }
    this.tutorialStep = 0;
    if (this.tutorialLayer) {
      this.tutorialLayer.destroy();
      this.tutorialLayer = null;
    }
    if (!ctx.saveData.tutorialDone) {
      void ctx.replaceSave({ ...ctx.saveData, tutorialDone: true });
    }
  }

  private flash(message: string): void {
    const label = makeLabel(canvasRoot(), message, 26, COLORS.white, 0, -330, 620);
    tween(label.node)
      .delay(1.1)
      .to(0.3, { scale: new Vec3(0.9, 0.9, 1) })
      .call(() => label.node.destroy())
      .start();
  }
}

/** 槽内是否存在同图案 ≥2 个（移出可用条件） */
function hasPatternPair(tray: readonly TraySlot[]): boolean {
  const counts = new Map<number, number>();
  for (const slot of tray) {
    counts.set(slot.pattern, (counts.get(slot.pattern) ?? 0) + 1);
  }
  for (const count of counts.values()) {
    if (count >= 2) {
      return true;
    }
  }
  return false;
}
