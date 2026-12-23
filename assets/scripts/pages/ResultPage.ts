import { _decorator, Component, Graphics, Node, director, tween, Vec3 } from 'cc';
import { ActionLock, DEFAULT_AD_RULES, degradeCost, evaluateAd, failSlotHint, starStates } from '../generated/core/index';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { Feedback } from '../app/Feedback';
import { COLORS, canvasRoot, clearChildren, makeBackground, makeButton, makeLabel, makeNode, makeRect } from '../ui/UiKit';
import { openAdMask } from '../ui/AdMask';

const { ccclass } = _decorator;

const MAX_LEVEL = 40;

/**
 * 结算页：一页两态（通关 / 失败）。
 *
 * 失败态按补充说明 Q-11 给出 A / B / B′ / C 四套按钮：
 * - A：本局未复活 + 广告可用 → 看视频清 3 格继续；
 * - B：广告不可用 + 金币 ≥50 → 花 50 金币清 3 格继续；
 * - B′：广告不可用 + 金币 <50 → 重试本关为主按钮，金币入口置灰；
 * - C：本局已复活或单局广告已满 3 次 → 重试 / 返回首页。
 * 标题不出现「失败」字样。
 */
@ccclass('ResultPage')
export class ResultPage extends Component {
  private content: Node | null = null;
  private adDenied = false;
  private busy = false;
  private readonly actionLock = new ActionLock();

  start(): void {
    const ctx = GameContext.instance;
    const result = ctx.lastResult;
    if (!result) {
      director.loadScene(SceneRoutes.home);
      return;
    }
    ctx.enterPage('result', { won: result.won, level: result.levelIndex });

    const root = canvasRoot();
    makeBackground(root);
    makeLabel(root, result.won ? '通关成功' : '差一点，再来一次', 58, result.won ? COLORS.primaryDark : COLORS.primary, 0, 470);
    makeLabel(root, `关卡 ${result.levelId}`, 26, COLORS.muted, 0, 410);
    this.content = makeNode(root, 'result-content', 720, 900, 0, 40);
    this.render();

    // 通关奖励落盘失败：奖励已在内存，提示但不阻断（R3）
    if (result.won && result.saveOk === false) {
      this.toast('存档保存失败，奖励已保留，稍后自动重试');
    }

    if (!result.won) {
      ctx.analytics.track('level_fail', { level: result.levelIndex, moves: result.moves });
    }
  }

  private render(): void {
    if (!this.content) {
      return;
    }
    clearChildren(this.content);
    const ctx = GameContext.instance;
    const result = ctx.lastResult;
    if (!result) {
      return;
    }
    if (result.won) {
      this.renderWin(result.levelIndex, result.moves, result.coinsEarned, result.stars, result.itemReward);
      return;
    }
    this.renderLose(result.levelIndex, result.moves);
  }

  private renderWin(levelIndex: number, moves: number, coinsEarned: number, stars: number, itemReward: number): void {
    const ctx = GameContext.instance;
    const panel = makeRect(this.content as Node, 'win-panel', 620, 430, 0, 190, COLORS.card, 24);
    this.renderStars(panel, stars);
    makeLabel(panel, `本局步数 ${moves}`, 28, COLORS.text, 0, 75);
    const record = ctx.saveData.levels[`L${String(levelIndex).padStart(3, '0')}`];
    if (record) {
      makeLabel(panel, `最好步数 ${record.bestMoves}`, 22, COLORS.muted, 0, 30);
    }
    const firstClear = coinsEarned >= 20;
    makeLabel(panel, `${firstClear ? '首通奖励' : '重玩奖励'} +${coinsEarned} 金币`, 30, COLORS.gold, 0, -30);
    if (itemReward > 0) {
      makeLabel(panel, `额外道具 ×${itemReward}（已放入道具栏）`, 22, COLORS.primaryDark, 0, -80);
    }
    makeLabel(panel, `当前金币 ${ctx.saveData.coins}`, 24, COLORS.muted, 0, -130);
    makeLabel(panel, `已解锁关卡 ${ctx.saveData.unlockedLevel} / ${MAX_LEVEL}`, 22, COLORS.muted, 0, -172);

    makeButton(this.content as Node, '下一关', 380, 82, 0, -100, () => {
      Feedback.tap();
      ctx.currentLevelIndex = Math.min(MAX_LEVEL, levelIndex + 1);
      director.loadScene(SceneRoutes.game);
    }, COLORS.primary, levelIndex < MAX_LEVEL);
    makeButton(this.content as Node, '再玩一次', 380, 78, 0, -200, () => {
      Feedback.tap();
      ctx.currentLevelIndex = levelIndex;
      director.loadScene(SceneRoutes.game);
    }, COLORS.primaryDark);
    makeButton(this.content as Node, '金币商店', 380, 78, 0, -295, () => {
      Feedback.tap();
      director.loadScene(SceneRoutes.shop);
    }, COLORS.primaryDark);
    makeButton(this.content as Node, '返回首页', 380, 78, 0, -390, () => {
      Feedback.tap();
      director.loadScene(SceneRoutes.home);
    }, COLORS.muted);
  }

  /** 三颗星逐颗点亮，未达成用描边态（R-02 展示口径） */
  private renderStars(panel: Node, stars: number): void {
    const states = starStates(stars);
    for (let i = 0; i < 3; i += 1) {
      const node = makeNode(panel, `star-${i}`, 54, 54, (i - 1) * 62, 145);
      const graphics = node.addComponent(Graphics);
      const filledStar = states[i] === true;
      graphics.fillColor = COLORS.gold;
      graphics.strokeColor = filledStar ? COLORS.gold : COLORS.muted;
      graphics.lineWidth = 3;
      drawStar(graphics, 24);
      if (filledStar) {
        graphics.fill();
      } else {
        graphics.stroke();
      }
    }
  }

  private renderLose(levelIndex: number, moves: number): void {
    const ctx = GameContext.instance;
    const panel = makeRect(this.content as Node, 'lose-panel', 620, 360, 0, 210, COLORS.card, 24);
    makeLabel(panel, `本局步数 ${moves}`, 28, COLORS.text, 0, 110);
    const capacity = ctx.game?.capacity ?? 7;
    makeLabel(panel, `槽位 ${ctx.game ? `${ctx.game.tray.length}/${capacity}` : '满'}`, 24, COLORS.muted, 0, 60);
    makeLabel(panel, failSlotHint(capacity), 20, COLORS.muted, 0, 10);
    makeLabel(panel, '再试一次，或者用一次复活继续', 22, COLORS.primaryDark, 0, -55, 560);

    const revived = ctx.runRevived || ctx.runAds.revive >= DEFAULT_AD_RULES.revivePerRun;
    const totalFull = ctx.runAds.total >= DEFAULT_AD_RULES.totalPerRun;
    // 复活入口可见性只由「本局是否已复活 / 单局广告是否已满 3 次」决定，与每日 20 次无关
    const adAvailable = ctx.canShowAd('revive') && !revived && !totalFull && !this.adDenied;
    const reviveCost = degradeCost('revive');
    const canPay = ctx.saveData.coins >= reviveCost;

    if (!revived && !totalFull) {
      if (adAvailable) {
        makeButton(this.content as Node, '看视频 · 清空 3 格继续', 460, 84, 0, 55, () => this.reviveByAd());
      } else if (canPay) {
        makeButton(this.content as Node, `花 ${reviveCost} 金币 · 清空 3 格继续`, 460, 84, 0, 55, () => void this.reviveByCoins(), COLORS.primary);
      } else {
        makeButton(this.content as Node, `金币不足（需 ${reviveCost}）`, 460, 78, 0, 55, () => undefined, COLORS.muted, false);
      }
      makeButton(this.content as Node, '重试本关', 380, 78, 0, -70, () => this.retry(levelIndex), adAvailable || canPay ? COLORS.primaryDark : COLORS.primary);
      makeButton(this.content as Node, '返回首页', 380, 74, 0, -170, () => this.goHome(), COLORS.muted);
      return;
    }

    makeLabel(this.content as Node, '本局复活次数已用完', 24, COLORS.muted, 0, 55);
    makeButton(this.content as Node, '重试本关', 380, 82, 0, -60, () => this.retry(levelIndex), COLORS.primary);
    makeButton(this.content as Node, '返回首页', 380, 74, 0, -170, () => this.goHome(), COLORS.muted);
  }

  private reviveByAd(): void {
    if (this.busy || !this.actionLock.tryAcquire()) {
      return;
    }
    const ctx = GameContext.instance;
    const decision = evaluateAd('revive', ctx.runAds, ctx.dailyAds, ctx.today);
    if (!ctx.canShowAd('revive') || !decision.allowed) {
      this.actionLock.release();
      this.adDenied = true;
      this.render();
      this.toast(decision.reason === 'daily_limit' ? '今日广告次数已用完' : '广告暂不可用');
      return;
    }
    const cost = degradeCost('revive');
    ctx.analytics.track('ad_request', { placement: 'revive', from: 'result' });
    openAdMask({
      placement: 'revive',
      title: '看视频 · 复活',
      desc: '完整观看后清空收纳槽 3 格，继续本局',
      adUnitId: ctx.adUnitId('revive'),
      fallbackCost: cost,
      onWatched: () => {
        // 先落盘发奖再进局内；落盘失败不阻断，由 GamePage 进局时再试并提示（R3）
        void ctx.recordAd('revive').then(() => {
          this.actionLock.release();
          this.doRevive();
        });
      },
      fallback: {
        label: `花 ${cost} 金币复活`,
        onSelect: () => {
          this.actionLock.release();
          void this.reviveByCoins();
        },
      },
      onClose: () => {
        this.actionLock.release();
        this.render();
      },
    });
  }

  private async reviveByCoins(): Promise<void> {
    if (this.busy || !this.actionLock.tryAcquire()) {
      return;
    }
    try {
      const ctx = GameContext.instance;
      const cost = degradeCost('revive');
      const spend = await ctx.spendCoins(cost);
      if (!spend.ok) {
        this.render();
        this.toast('金币不足');
        return;
      }
      // 落盘失败也不阻断复活；提示由 GamePage 进局时取走展示（R4 OBS-01）
      this.doRevive();
    } finally {
      this.actionLock.release();
    }
  }

  private doRevive(): void {
    const ctx = GameContext.instance;
    if (!ctx.reviveRun()) {
      this.retry(ctx.lastResult?.levelIndex ?? 1);
      return;
    }
    Feedback.play('win');
    ctx.enterPage('game', { resumed: true });
    director.loadScene(SceneRoutes.game);
  }

  private retry(levelIndex: number): void {
    const ctx = GameContext.instance;
    Feedback.tap();
    ctx.currentLevelIndex = levelIndex;
    ctx.resumeRequested = false;
    director.loadScene(SceneRoutes.game);
  }

  private goHome(): void {
    Feedback.tap();
    director.loadScene(SceneRoutes.home);
  }

  private toast(message: string): void {
    const label = makeLabel(canvasRoot(), message, 24, COLORS.white, 0, -250, 620);
    tween(label.node)
      .delay(1.1)
      .to(0.3, { scale: new Vec3(0.9, 0.9, 1) })
      .call(() => label.node.destroy())
      .start();
  }
}

/** 五角星路径：中心在 (0,0)，外径 radius */
function drawStar(graphics: Graphics, radius: number): void {
  const inner = radius * 0.45;
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? radius : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) {
      graphics.moveTo(x, y);
    } else {
      graphics.lineTo(x, y);
    }
  }
  graphics.close();
}
