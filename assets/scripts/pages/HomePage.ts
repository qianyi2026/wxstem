import { _decorator, Component } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';

const { ccclass } = _decorator;

/**
 * 首页：开始游戏 / 关卡选择 / 金币商店 / 设置 四个入口。
 * M1 只保留骨架，按钮绑定在 M2 实现。
 */
@ccclass('HomePage')
export class HomePage extends Component {
  start(): void {
    // TODO(M2): 绑定按钮 -> SceneRoutes.levelSelect / shop / settings
    void SceneRoutes;
  }
}
