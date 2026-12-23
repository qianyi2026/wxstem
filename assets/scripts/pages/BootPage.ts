import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { getAdConfigIssues, loadAdConfig } from '../app/AdConfig';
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
    const ctx = GameContext.instance;
    // 广告位配置与存档并行加载；配置缺失时广告入口自动置灰，不影响进入游戏
    await Promise.all([loadAdConfig(), ctx.boot()]);
    // 首版不做分享链路，隐藏右上角转发菜单（R1 D-13）
    ctx.platform.hideShareMenu();
    const adIssues = getAdConfigIssues();
    if (adIssues.length > 0) {
      // 广告位未配置只提示、不阻断：入口置灰并走金币/道具兜底
      makeLabel(canvasRoot(), '广告位未配置，广告入口将使用金币兜底', 20, COLORS.white, 0, -170, 660);
      this.scheduleOnce(() => director.loadScene(SceneRoutes.home), 1.2);
      return;
    }
    if (!ctx.adSupported) {
      // 基础库/微信版本过低：只禁用广告入口，游戏本身可正常玩
      makeLabel(canvasRoot(), '请升级微信到最新版本以获得完整体验', 22, COLORS.white, 0, -170, 660);
      this.scheduleOnce(() => director.loadScene(SceneRoutes.home), 2);
      return;
    }
    director.loadScene(SceneRoutes.home);
  }
}
