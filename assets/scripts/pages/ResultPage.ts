import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { COLORS, canvasRoot, makeBackground, makeButton, makeLabel } from '../ui/UiKit';

const { ccclass } = _decorator;

/** 结算页：展示本局结果、金币变化，提供重试 / 下一关 / 回首页 */
@ccclass('ResultPage')
export class ResultPage extends Component {
  start(): void {
    const ctx = GameContext.instance;
    const root = canvasRoot();
    makeBackground(root);
    const result = ctx.lastResult;
    if (!result) {
      director.loadScene(SceneRoutes.home);
      return;
    }

    makeLabel(root, result.won ? '通关成功' : '挑战失败', 60, result.won ? COLORS.primaryDark : COLORS.danger, 0, 330);
    makeLabel(root, `关卡 ${result.levelId}`, 30, COLORS.text, 0, 240);
    makeLabel(root, `步数 ${result.moves}`, 30, COLORS.text, 0, 180);
    makeLabel(root, result.coinsEarned > 0 ? `金币 +${result.coinsEarned}` : '金币 +0', 34, COLORS.gold, 0, 100);
    makeLabel(root, `当前金币 ${ctx.saveData.coins}`, 24, COLORS.muted, 0, 45);

    makeButton(root, result.won ? '再玩一次' : '重试本关', 380, 84, 0, -80, () => {
      ctx.currentLevelIndex = result.levelIndex;
      director.loadScene(SceneRoutes.game);
    });

    if (result.won && result.levelIndex < 40) {
      makeButton(root, '下一关', 380, 84, 0, -190, () => {
        ctx.currentLevelIndex = Math.min(40, result.levelIndex + 1);
        director.loadScene(SceneRoutes.game);
      }, COLORS.primaryDark);
    }

    makeButton(root, '返回首页', 380, 84, 0, result.won && result.levelIndex < 40 ? -300 : -190, () => {
      director.loadScene(SceneRoutes.home);
    }, COLORS.muted);
  }
}
