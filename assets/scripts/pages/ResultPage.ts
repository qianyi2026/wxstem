import { _decorator, Component } from 'cc';

const { ccclass } = _decorator;

/**
 * 结算页：展示通关结果、剩余步数与金币奖励。
 * M1 只保留骨架；奖励与存档写入在 M2 实现。
 */
@ccclass('ResultPage')
export class ResultPage extends Component {
  start(): void {
    // TODO(M2): 展示结果、写入本地存档、处理下一关/重试/回首页
  }
}
