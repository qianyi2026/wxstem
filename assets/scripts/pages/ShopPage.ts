import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { COLORS, canvasRoot, makeBackground, makeButton, makeLabel } from '../ui/UiKit';

const { ccclass } = _decorator;

/** 金币商店：M2 先保留入口，支付与真实商品在后续版本接入 */
@ccclass('ShopPage')
export class ShopPage extends Component {
  start(): void {
    const root = canvasRoot();
    makeBackground(root);
    makeLabel(root, '金币商店', 48, COLORS.primaryDark, 0, 380);
    makeLabel(root, '商品与支付将在后续版本开放', 26, COLORS.muted, 0, 260);
    makeLabel(root, '当前仅保留入口', 24, COLORS.muted, 0, 190);
    makeButton(root, '返回首页', 300, 76, 0, -300, () => director.loadScene(SceneRoutes.home), COLORS.primaryDark);
  }
}
