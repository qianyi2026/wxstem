import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { Feedback } from '../app/Feedback';
import { COLORS, canvasRoot, makeBackground, makeButton, makeLabel, makeRect } from '../ui/UiKit';

const { ccclass } = _decorator;

const MAX_LEVEL = 40;

/** 结算页：星级、步数、金币奖励明细，以及重试 / 下一关 / 商店 / 首页出口 */
@ccclass('ResultPage')
export class ResultPage extends Component {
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
    makeLabel(root, result.won ? '通关成功' : '挑战失败', 60, result.won ? COLORS.primaryDark : COLORS.danger, 0, 430);
    makeLabel(root, `关卡 ${result.levelId}`, 30, COLORS.text, 0, 360);

    const panel = makeRect(root, 'result-panel', 620, 430, 0, 80, COLORS.card, 24);
    const record = ctx.saveData.levels[result.levelId];
    const stars = record ? record.stars : 0;
    makeLabel(panel, stars > 0 ? '★'.repeat(stars) : '未获得星级', 40, COLORS.gold, 0, 140);
    makeLabel(panel, `本局步数 ${result.moves}`, 28, COLORS.text, 0, 70);
    if (record && record.cleared) {
      makeLabel(panel, `最好步数 ${record.bestMoves}`, 22, COLORS.muted, 0, 24);
    }

    const rewardTitle = result.won
      ? result.coinsEarned >= 10
        ? `首通奖励 +${result.coinsEarned} 金币`
        : `重复挑战 +${result.coinsEarned} 金币`
      : '未通关，无金币奖励';
    makeLabel(panel, rewardTitle, 30, result.won ? COLORS.gold : COLORS.muted, 0, -50);
    makeLabel(panel, `当前金币 ${ctx.saveData.coins}`, 24, COLORS.muted, 0, -100);
    makeLabel(panel, `已解锁关卡 ${ctx.saveData.unlockedLevel} / ${MAX_LEVEL}`, 22, COLORS.muted, 0, -145);

    const retryY = -160;
    makeButton(root, result.won ? '再玩一次' : '重试本关', 380, 84, 0, retryY, () => {
      Feedback.tap();
      ctx.currentLevelIndex = result.levelIndex;
      director.loadScene(SceneRoutes.game);
    });

    let nextY = retryY - 105;
    if (result.won && result.levelIndex < MAX_LEVEL) {
      makeButton(root, '下一关', 380, 84, 0, nextY, () => {
        Feedback.tap();
        ctx.currentLevelIndex = Math.min(MAX_LEVEL, result.levelIndex + 1);
        director.loadScene(SceneRoutes.game);
      }, COLORS.primaryDark);
      nextY -= 105;
    }

    makeButton(root, '去商店', 380, 78, 0, nextY, () => {
      Feedback.tap();
      director.loadScene(SceneRoutes.shop);
    }, COLORS.primaryDark);
    nextY -= 100;

    makeButton(root, '返回首页', 380, 78, 0, nextY, () => {
      Feedback.tap();
      director.loadScene(SceneRoutes.home);
    }, COLORS.muted);
  }
}
