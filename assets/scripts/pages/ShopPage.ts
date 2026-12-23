import { _decorator, Component } from 'cc';

const { ccclass } = _decorator;

/**
 * 金币商店页：展示商品、拉起支付或激励视频兑换。
 * M1 只保留骨架；支付与广告位 ID 需平台资质与运营配置。
 */
@ccclass('ShopPage')
export class ShopPage extends Component {
  start(): void {
    // TODO(M2): 商品列表、支付/激励视频兑换、刷新金币
  }
}
