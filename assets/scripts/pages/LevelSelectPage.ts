import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { Feedback } from '../app/Feedback';
import { COLORS, canvasRoot, makeBackground, makeButton, makeLabel } from '../ui/UiKit';

const { ccclass } = _decorator;

/** 关卡选择：40 关网格，未解锁关卡置灰 */
@ccclass('LevelSelectPage')
export class LevelSelectPage extends Component {
  start(): void {
    const ctx = GameContext.instance;
    ctx.enterPage('level_select');
    ctx.analytics.track('level_select', { unlocked: ctx.saveData.unlockedLevel });

    const root = canvasRoot();
    makeBackground(root);
    makeLabel(root, '关卡选择', 48, COLORS.primaryDark, 0, 570);
    makeLabel(root, `已解锁 ${ctx.saveData.unlockedLevel} / 40`, 24, COLORS.muted, 0, 522);
    makeLabel(root, `金币 ${ctx.saveData.coins}`, 24, COLORS.gold, 0, 486);

    const cols = 5;
    const cellW = 124;
    const cellH = 102;
    const startX = -((cols - 1) * cellW) / 2;
    const startY = 400;

    for (let index = 1; index <= 40; index += 1) {
      const row = Math.floor((index - 1) / cols);
      const col = (index - 1) % cols;
      const id = `L${String(index).padStart(3, '0')}`;
      const record = ctx.saveData.levels[id];
      const unlocked = index <= ctx.saveData.unlockedLevel;
      const text = record && record.cleared ? `${index} 关 ★${record.stars}` : `${index} 关`;
      makeButton(
        root,
        text,
        cellW - 14,
        cellH - 14,
        startX + col * cellW,
        startY - row * cellH,
        () => {
          ctx.currentLevelIndex = index;
          Feedback.tap();
          director.loadScene(SceneRoutes.game);
        },
        COLORS.primary,
        unlocked,
      );
    }

    makeButton(root, '返回首页', 300, 76, 0, -570, () => {
      Feedback.tap();
      director.loadScene(SceneRoutes.home);
    }, COLORS.primaryDark);
  }
}
