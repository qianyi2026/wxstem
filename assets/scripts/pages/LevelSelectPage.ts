import { _decorator, Component } from 'cc';

const { ccclass } = _decorator;

/**
 * 关卡选择页：展示 1~40 关的解锁与星级状态。
 * M1 只保留骨架，列表数据来自 assets/resources/configs/levels。
 */
@ccclass('LevelSelectPage')
export class LevelSelectPage extends Component {
  start(): void {
    // TODO(M2): 读取关卡配置，生成关卡按钮并处理解锁状态
  }
}
