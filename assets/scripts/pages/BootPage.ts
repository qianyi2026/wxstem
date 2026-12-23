import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { preloadPatternArt } from '../ui/PatternArt';
import { COLORS, canvasRoot, makeBackground, makeLabel } from '../ui/UiKit';

const { ccclass } = _decorator;

/** 启动页：读取存档、初始化平台适配与埋点，然后进入首页 */
@ccclass('BootPage')
export class BootPage extends Component {
  start(): void {
    const root = canvasRoot();
    makeBackground(root, COLORS.primary);
    makeLabel(root, '叠宝石', 76, COLORS.white, 0, 140);
    makeLabel(root, '分层堆叠 · 三消收集', 28, COLORS.white, 0, 50);
    makeLabel(root, '加载中…', 24, COLORS.white, 0, -80);
    GameContext.instance.enterPage('boot');
    preloadPatternArt();
    void this.boot();
  }

  private async boot(): Promise<void> {
    await GameContext.instance.boot();
    director.loadScene(SceneRoutes.home);
  }
}
