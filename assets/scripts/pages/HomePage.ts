import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { COLORS, canvasRoot, makeBackground, makeButton, makeLabel } from '../ui/UiKit';

const { ccclass } = _decorator;

/** 首页：开始游戏、关卡选择、商店、设置入口 */
@ccclass('HomePage')
export class HomePage extends Component {
  start(): void {
    const ctx = GameContext.instance;
    const root = canvasRoot();
    makeBackground(root);
    makeLabel(root, '叠宝石', 72, COLORS.primaryDark, 0, 470);
    makeLabel(root, '点击方块，凑齐三枚同款', 26, COLORS.muted, 0, 395);
    makeLabel(root, `金币 ${ctx.saveData.coins}`, 30, COLORS.gold, 0, 300);

    makeButton(root, '开始游戏', 420, 92, 0, 150, () => {
      ctx.currentLevelIndex = ctx.saveData.unlockedLevel;
      director.loadScene(SceneRoutes.game);
    });
    makeButton(root, '关卡选择', 420, 84, 0, 30, () => director.loadScene(SceneRoutes.levelSelect), COLORS.primaryDark);
    makeButton(root, '金币商店', 420, 84, 0, -80, () => director.loadScene(SceneRoutes.shop), COLORS.primaryDark);
    makeButton(root, '设置', 420, 84, 0, -190, () => director.loadScene(SceneRoutes.settings), COLORS.primaryDark);

    makeLabel(root, 'M2 · 核心玩法闭环', 22, COLORS.muted, 0, -520);
  }
}
