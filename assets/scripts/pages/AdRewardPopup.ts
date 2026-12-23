import { _decorator, Component, Label, director } from 'cc';
import { DEFAULT_AD_RULES, DEGRADE_COSTS, normalizeDaily } from '../generated/core/index';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { Feedback } from '../app/Feedback';
import { COLORS, canvasRoot, makeBackground, makeButton, makeLabel, makeRect } from '../ui/UiKit';

const { ccclass } = _decorator;

/**
 * 广告复活 / 增益页：展示两个激励视频点位与本局、今日剩余次数，
 * 并提供 Mock 播放入口，用于验收「看完发奖 / 无填充保底」两条链路。
 */
@ccclass('AdRewardPopup')
export class AdRewardPopup extends Component {
  private resultLabel: Label | null = null;
  private busy = false;

  start(): void {
    const ctx = GameContext.instance;
    ctx.enterPage('ad_reward');
    const root = canvasRoot();
    makeBackground(root, COLORS.overlay);
    makeLabel(root, '广告弹窗', 44, COLORS.white, 0, 520);
    makeLabel(root, '激励视频点位与频控说明（遮罩层）', 24, COLORS.white, 0, 470);

    const panel = makeRect(root, 'ad-panel', 620, 620, 0, 100, COLORS.card, 24);
    const daily = normalizeDaily(ctx.dailyAds, ctx.today);
    const dailyLeft = Math.max(0, DEFAULT_AD_RULES.dailyLimit - daily.usedToday);

    makeLabel(panel, '失败复活', 28, COLORS.primaryDark, -190, 170, 220);
    makeLabel(panel, `清掉收纳槽 3 格 · 单局 ${DEFAULT_AD_RULES.revivePerRun} 次`, 22, COLORS.muted, 20, 170, 400);
    makeLabel(panel, '局内增益', 28, COLORS.primaryDark, -190, 90, 220);
    makeLabel(panel, `洗牌 / +3 槽位 · 单局 ${DEFAULT_AD_RULES.boostPerRun} 次`, 22, COLORS.muted, 20, 90, 400);
    makeLabel(
      panel,
      `本局已用：复活 ${ctx.runAds.revive}/${DEFAULT_AD_RULES.revivePerRun} · 增益 ${ctx.runAds.boost}/${DEFAULT_AD_RULES.boostPerRun} · 总 ${ctx.runAds.total}/${DEFAULT_AD_RULES.totalPerRun}`,
      20,
      COLORS.text,
      0,
      20,
      560,
    );
    makeLabel(panel, `今日剩余广告：${dailyLeft} / ${DEFAULT_AD_RULES.dailyLimit}`, 20, COLORS.muted, 0, -20, 560);
    makeLabel(panel, `广告不可用时按金币降级：复活 ${DEGRADE_COSTS.revive} / 增益 ${DEGRADE_COSTS.boost_shuffle}`, 20, COLORS.muted, 0, -60, 560);

    this.resultLabel = makeLabel(panel, '尚未播放', 22, COLORS.primaryDark, 0, -100, 560);
    makeButton(panel, '模拟播放激励视频', 400, 68, 0, -170, () => void this.playDemo());

    makeButton(root, '去局内体验', 300, 76, -170, -360, () => {
      Feedback.tap();
      director.loadScene(SceneRoutes.game);
    });
    makeButton(root, '返回首页', 300, 76, 170, -360, () => {
      Feedback.tap();
      director.loadScene(SceneRoutes.home);
    }, COLORS.muted);
    makeLabel(root, '当前无真实广告位 ID，播放走 Mock 适配层；本页仅用于自测', 20, COLORS.white, 0, -470);
  }

  private async playDemo(): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    const ctx = GameContext.instance;
    ctx.analytics.track('ad_request', { placement: 'revive', from: 'ad_reward_page' });
    try {
      const result = await ctx.platform.showRewardedVideo('mock-reward-demo');
      if (this.resultLabel) {
        this.resultLabel.string = result.watched ? '完整观看，正常发奖' : '未看完，不发放（演示）';
      }
      ctx.analytics.track('ad_result', { placement: 'revive', filled: result.watched, from: 'ad_reward_page' });
      if (!result.watched) {
        ctx.analytics.track('ad_fallback', { placement: 'revive', from: 'ad_reward_page' });
      }
    } catch {
      if (this.resultLabel) {
        this.resultLabel.string = '无广告填充，结算页会切换为金币降级出口';
      }
      ctx.analytics.track('ad_fallback', { placement: 'revive', from: 'ad_reward_page', error: true });
    } finally {
      this.busy = false;
    }
  }
}
