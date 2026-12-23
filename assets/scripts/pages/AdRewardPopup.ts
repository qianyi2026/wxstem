import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { COLORS, canvasRoot, makeBackground, makeButton, makeLabel, makeRect } from '../ui/UiKit';

const { ccclass } = _decorator;

/** 广告复活/增益弹窗占位场景：M2 的实际弹窗在局内页以浮层实现 */
@ccclass('AdRewardPopup')
export class AdRewardPopup extends Component {
  start(): void {
    const root = canvasRoot();
    makeBackground(root, COLORS.overlay);
    const panel = makeRect(root, 'ad-panel', 560, 360, 0, 0, COLORS.card, 24);
    makeLabel(panel, '广告复活 / 增益', 38, COLORS.primaryDark, 0, 90);
    makeLabel(panel, '局内以浮层形式接入', 26, COLORS.muted, 0, 20);
    makeButton(panel, '返回首页', 300, 76, 0, -90, () => director.loadScene(SceneRoutes.home), COLORS.primaryDark);
  }
}
