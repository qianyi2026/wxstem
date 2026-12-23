import { _decorator, Component } from 'cc';

const { ccclass } = _decorator;

/**
 * 广告复活 / 增益弹窗：局内失败后二次机会入口。
 * M1 只保留骨架；激励视频调用走 platform.showRewardedVideo(adUnitId)。
 */
@ccclass('AdRewardPopup')
export class AdRewardPopup extends Component {
  start(): void {
    // TODO(M2): 播放激励视频，按 watched 结果决定是否发放复活/增益
  }
}
