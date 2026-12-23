import { _decorator, Component } from 'cc';

const { ccclass } = _decorator;

/**
 * 局内页：加载关卡、渲染网格、处理移动与步数结算。
 * M1 只保留骨架；玩法逻辑在 M2 基于 core 层关卡数据实现。
 */
@ccclass('GamePage')
export class GamePage extends Component {
  start(): void {
    // TODO(M2): 按关卡 JSON 渲染棋盘，处理输入并在结束时进入结算页
  }
}
