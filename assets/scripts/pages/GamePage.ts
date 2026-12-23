import { _decorator, Component, JsonAsset, Label, Node, UIOpacity, director, resources, tween, Vec3 } from 'cc';
import {
  DEFAULT_AD_RULES,
  StackGame,
  consumeItem,
  evaluateAd,
  itemCount,
  recordAdUse,
  resolveRewardedPlayback,
} from '../generated/core/index';
import type { ClickResult, GameEvent, ItemKind, LevelConfig, RewardPlacement, TraySlot } from '../generated/core/index';
import { GameContext } from '../app/GameContext';
import { Feedback } from '../app/Feedback';
import { SceneRoutes } from '../app/SceneRoutes';
import { renderPattern } from '../ui/PatternArt';
import { playMatchFx, preloadMatchFx } from '../ui/MatchFx';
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

/**
 * 局内页：分层棋盘 + 7 格收纳槽 + 三消。
 * 点击当帧先调用 StackGame.click() 完成规则结算，再按返回事件播放动画；
 * 复活/增益优先消耗商店道具，没有道具再走激励视频（无填充时保底发放）。
 */
@ccclass('GamePage')
export class GamePage extends Component {
  private game: StackGame | null = null;
  private level: LevelConfig | null = null;
  private blockNodes = new Map<string, Node>();
  private trayLayer: Node | null = null;
  private boostLayer: Node | null = null;
  private hud: Label | null = null;
  private overlay: Node | null = null;
  private lastTray: readonly TraySlot[] = [];
  private busy = false;

  private traySlotSize = 64;
  private trayStep = 72;
  private trayStartX = 0;

  start(): void {
    const root = canvasRoot();
    makeBackground(root);
    preloadMatchFx();
    const ctx = GameContext.instance;
    ctx.enterPage('game');
    const path = `configs/levels/level-${String(ctx.currentLevelIndex).padStart(3, '0')}`;
    resources.load(path, JsonAsset, (err, asset) => {
      if (err || !asset) {
        makeLabel(root, '关卡配置加载失败，请先执行 npm run sync', 26, COLORS.danger, 0, 0);
        return;
      }
      this.level = asset.json as LevelConfig;
      this.begin(this.level);
    });
  }

  private begin(level: LevelConfig): void {
    const ctx = GameContext.instance;
    const root = canvasRoot();
    ctx.currentLevel = level;
    ctx.resetRunAds();
    this.game = new StackGame(level);
    ctx.analytics.track('level_start', {
      level: ctx.currentLevelIndex,
      blocks: level.blocks.length,
      patterns: level.patternCount,
    });

    makeButton(root, '返回', 110, 56, -290, 590, () => director.loadScene(SceneRoutes.home), COLORS.muted);
    makeButton(root, '广告', 96, 52, 292, 590, () => director.loadScene(SceneRoutes.adReward), COLORS.muted);
    makeLabel(root, level.name, 34, COLORS.primaryDark, 0, 590);
    this.hud = makeLabel(root, '', 24, COLORS.text, 0, 540);

    this.buildBoard(root, level);
    this.trayLayer = makeNode(root, 'tray', 720, 150, 0, TRAY_Y);
    this.boostLayer = makeNode(root, 'boosts', 720, 120, 0, -540);
    this.lastTray = [];
    this.refreshHud();
    this.renderTray(false);
    this.renderBoosts();
  }

  private buildBoard(root: Node, level: LevelConfig): void {
    const originX = -((level.cols - 1) * BOARD_STEP) / 2;
    const originY = ((level.rows - 1) * BOARD_STEP) / 2;
    const blocks = [...level.blocks].sort((a, b) => a.layer - b.layer);

    for (const block of blocks) {
      const x = originX + block.col * BOARD_STEP + block.layer * 18;
      const y = originY - block.row * BOARD_STEP + block.layer * 18 + 150;
      const node = makeNode(root, block.id, BOARD_SIZE, BOARD_SIZE, x, y);
      renderPattern(node, block.pattern, BOARD_SIZE);
      node.on(Node.EventType.TOUCH_END, () => this.onBlockTap(block.id), node);
      this.blockNodes.set(block.id, node);
    }
  }

  private onBlockTap(blockId: string): void {
    if (!this.game || !this.level || this.overlay || this.busy) {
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
    }, matched ? 0.24 : 0.12);

    if (this.game.status === 'won') {
      this.scheduleOnce(() => void this.handleWin(), 0.7);
    } else if (this.game.status === 'lost') {
      this.scheduleOnce(() => this.showFailOverlay(), 0.6);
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
      } else if (event.type === 'revive') {
        Feedback.play('win');
      }
    }
  }

  /** 消除：在旧槽位位置放大淡出一个图案残影 */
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

  /** animate=true 时新入槽图案做一次弹入；消除后重建则不弹 */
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
      const previous = this.lastTray[i];
      const isNew = !previous || previous.pattern !== slot.pattern || previous.blockId !== slot.blockId;
      if (animate && isNew) {
        holder.setScale(0.5, 0.5, 1);
        tween(holder).to(0.14, { scale: new Vec3(1, 1, 1) }).start();
      }
    }
    this.lastTray = this.game.tray.slice();
  }

  private renderBoosts(): void {
    if (!this.boostLayer) {
      return;
    }
    clearChildren(this.boostLayer);
    const ctx = GameContext.instance;
    const boostLeft = Math.max(0, DEFAULT_AD_RULES.boostPerRun - ctx.runAds.boost);
    const canAd = boostLeft > 0 && ctx.runAds.total < DEFAULT_AD_RULES.totalPerRun;

    const shuffleTickets = itemCount(ctx.saveData, 'shuffle');
    const slotTickets = itemCount(ctx.saveData, 'slots');

    makeButton(
      this.boostLayer,
      shuffleTickets > 0 ? `洗牌券 ×${shuffleTickets}` : `洗牌广告 (${boostLeft})`,
      250,
      68,
      -140,
      0,
      () => void this.useBoost('boost_shuffle'),
      shuffleTickets > 0 ? COLORS.primary : COLORS.primaryDark,
      shuffleTickets > 0 || canAd,
    );
    makeButton(
      this.boostLayer,
      slotTickets > 0 ? `槽位券 ×${slotTickets}` : `+3 槽位 (${boostLeft})`,
      250,
      68,
      140,
      0,
      () => void this.useBoost('boost_slots'),
      slotTickets > 0 ? COLORS.primary : COLORS.primaryDark,
      slotTickets > 0 || canAd,
    );
  }

  private async useBoost(kind: RewardPlacement): Promise<void> {
    const ctx = GameContext.instance;
    if (!this.game || this.game.status !== 'playing') {
      return;
    }
    const item: ItemKind = kind === 'boost_shuffle' ? 'shuffle' : 'slots';
    if (itemCount(ctx.saveData, item) > 0) {
      const consumed = consumeItem(ctx.saveData, item);
      if (consumed.ok) {
        await ctx.replaceSave(consumed.save);
        ctx.analytics.track('item_use', { item, placement: kind, left: itemCount(consumed.save, item) });
        this.applyBoost(kind);
        this.flash(item === 'shuffle' ? '使用洗牌券' : '使用槽位券 +3');
        return;
      }
    }

    const decision = evaluateAd(kind, ctx.runAds, ctx.saveData.ads, ctx.today);
    if (!decision.allowed) {
      this.flash(decision.reason === 'daily_limit' ? '今日广告次数已用完' : '本局广告次数已用完');
      return;
    }
    ctx.analytics.track('ad_request', { placement: kind, from: 'game' });
    const filled = await this.playRewarded(kind);
    resolveRewardedPlayback(filled);
    this.recordAd(kind);
    if (!filled) {
      ctx.analytics.track('ad_fallback', { placement: kind });
    }
    this.applyBoost(kind);
    this.flash(filled ? (item === 'shuffle' ? '已洗牌' : '槽位 +3') : '广告未填充，已保底发放');
  }

  private applyBoost(kind: RewardPlacement): void {
    const ctx = GameContext.instance;
    if (kind === 'boost_shuffle') {
      this.game?.shufflePatterns();
    } else {
      this.game?.addSlots(3);
    }
    ctx.analytics.track('boost', { placement: kind });
    this.redrawBoardPatterns();
    this.refreshHud();
    this.renderTray(false);
    this.renderBoosts();
  }

  /** 洗牌后重绘棋盘剩余方块的图案 */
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

  private showFailOverlay(): void {
    if (!this.game || this.overlay) {
      return;
    }
    const ctx = GameContext.instance;
    ctx.analytics.track('level_fail', { level: ctx.currentLevelIndex, moves: this.game.moves });
    Feedback.play('fail');
    Feedback.vibrate();

    const root = canvasRoot();
    const layer = makeRect(root, 'fail-overlay', 720, 1280, 0, 0, COLORS.overlay);
    const panel = makeRect(layer, 'fail-panel', 580, 470, 0, 0, COLORS.card, 24);
    panel.setScale(0.85, 0.85, 1);
    tween(panel).to(0.16, { scale: new Vec3(1, 1, 1) }).start();

    makeLabel(panel, '收纳槽满了', 38, COLORS.danger, 0, 165);
    makeLabel(panel, `本局共 ${this.game.moves} 步`, 26, COLORS.muted, 0, 112);

    const reviveTickets = itemCount(ctx.saveData, 'revive');
    const decision = evaluateAd('revive', ctx.runAds, ctx.saveData.ads, ctx.today);

    if (reviveTickets > 0) {
      makeButton(panel, `用复活券复活 ×${reviveTickets}`, 440, 78, 0, 34, () => void this.reviveByItem(layer));
      if (decision.allowed) {
        makeButton(panel, '看广告复活（清 3 格）', 400, 62, 0, -48, () => void this.reviveByAd(layer), COLORS.primaryDark);
      }
    } else if (decision.allowed) {
      makeButton(panel, '看广告复活（清 3 格）', 440, 78, 0, 34, () => void this.reviveByAd(layer));
    } else {
      makeLabel(panel, decision.reason === 'daily_limit' ? '今日广告次数已用完' : '本局复活次数已用完', 24, COLORS.muted, 0, 34);
    }

    makeButton(panel, '放弃并结算', 360, 72, 0, -150, () => this.giveUp(), COLORS.muted);
    this.overlay = layer;
  }

  private async reviveByItem(layer: Node): Promise<void> {
    const ctx = GameContext.instance;
    if (!this.game) {
      return;
    }
    const consumed = consumeItem(ctx.saveData, 'revive');
    if (!consumed.ok) {
      return;
    }
    await ctx.replaceSave(consumed.save);
    ctx.analytics.track('item_use', { item: 'revive', left: itemCount(consumed.save, 'revive') });
    const revived = this.game.revive(3);
    if (!revived.ok) {
      return;
    }
    layer.destroy();
    this.overlay = null;
    this.afterRevive(true);
  }

  private async reviveByAd(layer: Node): Promise<void> {
    const ctx = GameContext.instance;
    const decision = evaluateAd('revive', ctx.runAds, ctx.saveData.ads, ctx.today);
    if (!decision.allowed || !this.game) {
      return;
    }
    ctx.analytics.track('ad_request', { placement: 'revive', from: 'game' });
    const filled = await this.playRewarded('revive');
    resolveRewardedPlayback(filled);
    this.recordAd('revive');
    if (!filled) {
      ctx.analytics.track('ad_fallback', { placement: 'revive' });
    }
    const revived = this.game.revive(3);
    if (!revived.ok) {
      return;
    }
    layer.destroy();
    this.overlay = null;
    this.afterRevive(filled);
  }

  private afterRevive(fromAd: boolean): void {
    const ctx = GameContext.instance;
    ctx.analytics.track('revive', { via: fromAd ? 'ad' : 'item' });
    Feedback.play('win');
    Feedback.vibrate();
    this.flash(fromAd ? '复活成功，清掉 3 格' : '复活券生效，清掉 3 格');
    this.refreshHud();
    this.renderTray(false);
    this.renderBoosts();
  }

  private giveUp(): void {
    const ctx = GameContext.instance;
    if (!this.game || !this.level) {
      director.loadScene(SceneRoutes.home);
      return;
    }
    ctx.analytics.track('level_giveup', { level: ctx.currentLevelIndex, moves: this.game.moves });
    ctx.lastResult = {
      levelIndex: ctx.currentLevelIndex,
      levelId: this.level.id,
      won: false,
      moves: this.game.moves,
      coinsEarned: 0,
    };
    director.loadScene(SceneRoutes.result);
  }

  private async handleWin(): Promise<void> {
    const ctx = GameContext.instance;
    if (!this.game || !this.level) {
      return;
    }
    Feedback.play('win');
    ctx.analytics.track('level_win', { level: ctx.currentLevelIndex, moves: this.game.moves });
    await ctx.finishLevel(this.level, ctx.currentLevelIndex, this.game.moves);
    director.loadScene(SceneRoutes.result);
  }

  private async playRewarded(kind: RewardPlacement): Promise<boolean> {
    try {
      const result = await GameContext.instance.platform.showRewardedVideo(`mock-${kind}`);
      return result.watched;
    } catch {
      // 无填充/播放失败：走保底
      return false;
    }
  }

  private recordAd(kind: RewardPlacement): void {
    const ctx = GameContext.instance;
    const recorded = recordAdUse(kind, ctx.runAds, ctx.saveData.ads, ctx.today);
    ctx.runAds = recorded.run;
    ctx.saveData = {
      ...ctx.saveData,
      ads: { ...recorded.daily, totalUsed: ctx.saveData.ads.totalUsed + 1 },
    };
    void ctx.persist();
    ctx.analytics.track('ad_result', { placement: kind, total: ctx.runAds.total });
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
