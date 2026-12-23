import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { Feedback } from '../app/Feedback';
import { COLORS, canvasRoot, makeBackground, makeButton, makeLabel } from '../ui/UiKit';

const { ccclass } = _decorator;

/** 首页：开始游戏、关卡选择、商店、设置、广告复活/增益入口 */
@ccclass('HomePage')
export class HomePage extends Component {
  start(): void {
    const ctx = GameContext.instance;
    ctx.enterPage('home');
    const root = canvasRoot();
    makeBackground(root);
    makeLabel(root, '叠宝石', 72, COLORS.primaryDark, 0, 470);
    makeLabel(root, '点击方块，凑齐三枚同款', 26, COLORS.muted, 0, 395);
    makeLabel(root, `金币 ${ctx.saveData.coins}`, 30, COLORS.gold, 0, 310);

    makeButton(root, ctx.saveData.unlockedLevel > 1 ? `继续第 ${ctx.saveData.unlockedLevel} 关` : '开始游戏', 420, 92, 0, 175, () => {
      ctx.currentLevelIndex = ctx.saveData.unlockedLevel;
      Feedback.tap();
      director.loadScene(SceneRoutes.game);
    });
    makeButton(root, '关卡选择', 420, 84, 0, 60, () => this.go(SceneRoutes.levelSelect), COLORS.primaryDark);
    makeButton(root, `金币商店 · 道具 ${ctx.saveData.items.undo + ctx.saveData.items.shuffle + ctx.saveData.items.remove}`, 420, 84, 0, -50, () => this.go(SceneRoutes.shop), COLORS.primaryDark);
    makeButton(root, '设置', 420, 84, 0, -160, () => this.go(SceneRoutes.settings), COLORS.primaryDark);
    makeButton(root, '广告复活 / 增益说明', 360, 68, 0, -255, () => this.go(SceneRoutes.adReward), COLORS.muted);

    makeLabel(root, 'M3 · 八页贯通版本 · 首版零采集', 22, COLORS.muted, 0, -520);
  }

  private go(route: (typeof SceneRoutes)[keyof typeof SceneRoutes]): void {
    Feedback.tap();
    director.loadScene(route);
  }
}
