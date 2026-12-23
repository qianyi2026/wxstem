import { _decorator, Component, Graphics, JsonAsset, Label, Node, director, resources, tween, Vec3 } from 'cc';
import {
  DEFAULT_AD_RULES,
  StackGame,
  evaluateAd,
  recordAdUse,
  resolveRewardedPlayback,
} from '../generated/core/index';
import type { ClickResult, LevelConfig, RewardPlacement } from '../generated/core/index';
import { GameContext } from '../app/GameContext';
import { SceneRoutes } from '../app/SceneRoutes';
import {
  COLORS,
  canvasRoot,
  clearChildren,
  drawPattern,
  makeBackground,
  makeButton,
  makeLabel,
  makeNode,
  makeRect,
} from '../ui/UiKit';

const { ccclass } = _decorator;

/**
 * 局内页：分层棋盘 + 7 格收纳槽 + 三消。
 * 点击当帧先调用 StackGame.click() 完成规则结算，再播放缩放消失动画。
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

  start(): void {
    const root = canvasRoot();
    makeBackground(root);
    const ctx = GameContext.instance;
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
    ctx.analytics.track('level_start', { level: ctx.currentLevelIndex });

    makeButton(root, '返回', 110, 56, -290, 590, () => director.loadScene(SceneRoutes.home), COLORS.muted);
    makeLabel(root, level.name, 34, COLORS.primaryDark, 0, 590);
    this.hud = makeLabel(root, '', 24, COLORS.text, 0, 540);

    this.buildBoard(root, level);
    this.trayLayer = makeNode(root, 'tray', 720, 150, 0, -430);
    this.boostLayer = makeNode(root, 'boosts', 720, 120, 0, -540);
    this.refreshHud();
    this.renderTray();
    this.renderBoosts();
  }

  private buildBoard(root: Node, level: LevelConfig): void {
    const size = 84;
    const step = 92;
    const originX = -((level.cols - 1) * step) / 2;
    const originY = ((level.rows - 1) * step) / 2;
    const blocks = [...level.blocks].sort((a, b) => a.layer - b.layer);

    for (const block of blocks) {
      const x = originX + block.col * step + block.layer * 18;
      const y = originY - block.row * step + block.layer * 18 + 150;
      const node = makeNode(root, block.id, size, size, x, y);
      const graphics = node.addComponent(Graphics);
      drawPattern(graphics, block.pattern, size);
      node.on(Node.EventType.TOUCH_END, () => this.onBlockTap(block.id), node);
      this.blockNodes.set(block.id, node);
    }
  }

  private onBlockTap(blockId: string): void {
    if (!this.game || this.overlay) {
      return;
    }
    const result: ClickResult = this.game.click(blockId);
    if (!result.accepted) {
      return;
    }
    // 规则已经结算，以下只做表现
    this.playPickAnimation(blockId);
    this.refreshHud();
    this.renderTray();

    if (this.game.status === 'won') {
      this.scheduleOnce(() => void this.handleWin(), 0.45);
    } else if (this.game.status === 'lost') {
      this.scheduleOnce(() => this.showFailOverlay(), 0.35);
    }
  }

  private playPickAnimation(blockId: string): void {
    const node = this.blockNodes.get(blockId);
    if (!node) {
      return;
    }
    this.blockNodes.delete(blockId);
    tween(node)
      .to(0.12, { scale: new Vec3(0.55, 0.55, 1) })
      .call(() => node.destroy())
      .start();
  }

  private refreshHud(): void {
    if (!this.game || !this.hud) {
      return;
    }
    this.hud.string = `剩余 ${this.game.remainingCount}  |  步数 ${this.game.moves}  |  槽位 ${this.game.tray.length}/${this.game.capacity}`;
  }

  private renderTray(): void {
    if (!this.game || !this.trayLayer) {
      return;
    }
    clearChildren(this.trayLayer);
    const capacity = this.game.capacity;
    const size = capacity > 8 ? 54 : 64;
    const step = capacity > 8 ? 62 : 72;
    const startX = -((capacity - 1) * step) / 2;
    for (let i = 0; i < capacity; i += 1) {
      const x = startX + i * step;
      makeRect(this.trayLayer, `slot-${i}`, size, size, x, 0, COLORS.slot, 10);
      const slot = this.game.tray[i];
      if (slot) {
        const holder = makeNode(this.trayLayer, `slot-pattern-${i}`, size, size, x, 0);
        drawPattern(holder.addComponent(Graphics), slot.pattern, size * 0.82);
      }
    }
  }

  private renderBoosts(): void {
    if (!this.boostLayer) {
      return;
    }
    clearChildren(this.boostLayer);
    const ctx = GameContext.instance;
    const boostUsed = ctx.runAds.boost;
    const left = Math.max(0, DEFAULT_AD_RULES.boostPerRun - boostUsed);
    const canUse = left > 0 && ctx.runAds.total < DEFAULT_AD_RULES.totalPerRun;

    makeButton(this.boostLayer, `洗牌广告 (${left})`, 250, 68, -140, 0, () => void this.useBoost('boost_shuffle'), COLORS.primaryDark, canUse);
    makeButton(this.boostLayer, `+3 槽位 (${left})`, 250, 68, 140, 0, () => void this.useBoost('boost_slots'), COLORS.primaryDark, canUse);
  }

  private async useBoost(kind: RewardPlacement): Promise<void> {
    const ctx = GameContext.instance;
    const decision = evaluateAd(kind, ctx.runAds, ctx.saveData.ads, ctx.today);
    if (!decision.allowed) {
      this.flash('本局广告次数已用完');
      return;
    }
    ctx.analytics.track('ad_request', { placement: kind });
    const filled = await this.playRewarded(kind);
    resolveRewardedPlayback(filled);
    this.recordAd(kind);
    if (kind === 'boost_shuffle') {
      this.game?.shufflePatterns();
      this.flash(filled ? '已洗牌' : '广告未填充，已保底洗牌');
    } else {
      this.game?.addSlots(3);
      this.flash(filled ? '槽位 +3' : '广告未填充，已保底 +3 槽位');
    }
    ctx.analytics.track('boost', { placement: kind, filled });
    this.refreshHud();
    this.renderTray();
    this.renderBoosts();
  }

  private showFailOverlay(): void {
    if (!this.game || this.overlay) {
      return;
    }
    const ctx = GameContext.instance;
    ctx.analytics.track('level_fail', { level: ctx.currentLevelIndex });
    const root = canvasRoot();
    const layer = makeRect(root, 'fail-overlay', 720, 1280, 0, 0, COLORS.overlay);
    const panel = makeRect(layer, 'fail-panel', 580, 430, 0, 0, COLORS.card, 24);
    makeLabel(panel, '收纳槽满了', 38, COLORS.danger, 0, 140);
    makeLabel(panel, `本局共 ${this.game.moves} 步`, 26, COLORS.muted, 0, 90);

    const decision = evaluateAd('revive', ctx.runAds, ctx.saveData.ads, ctx.today);
    if (decision.allowed) {
      makeButton(panel, '看广告复活（清 3 格）', 440, 78, 0, 10, () => void this.reviveByAd(layer));
    } else {
      makeLabel(panel, '本局复活次数已用完', 24, COLORS.muted, 0, 10);
    }
    makeButton(panel, '放弃并结算', 360, 72, 0, -110, () => this.giveUp(), COLORS.muted);
    this.overlay = layer;
  }

  private async reviveByAd(layer: Node): Promise<void> {
    const ctx = GameContext.instance;
    const decision = evaluateAd('revive', ctx.runAds, ctx.saveData.ads, ctx.today);
    if (!decision.allowed || !this.game) {
      return;
    }
    ctx.analytics.track('ad_request', { placement: 'revive' });
    const filled = await this.playRewarded('revive');
    resolveRewardedPlayback(filled);
    this.recordAd('revive');
    const revived = this.game.revive(3);
    if (!revived.ok) {
      return;
    }
    layer.destroy();
    this.overlay = null;
    ctx.analytics.track('revive', { filled });
    this.flash(filled ? '复活成功，清掉 3 格' : '广告未填充，已保底复活');
    this.refreshHud();
    this.renderTray();
    this.renderBoosts();
  }

  private giveUp(): void {
    const ctx = GameContext.instance;
    if (!this.game || !this.level) {
      director.loadScene(SceneRoutes.home);
      return;
    }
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
    tween(label.node).delay(1.1).to(0.3, { scale: new Vec3(0.9, 0.9, 1) }).call(() => label.node.destroy()).start();
  }
}
