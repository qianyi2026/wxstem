import { _decorator, Component } from 'cc';

const { ccclass } = _decorator;

/**
 * 启动页：平台初始化、配置预加载，完成后进入首页。
 * M1 只保留生命周期骨架；M2 接入 platform.createPlatform() 与关卡配置加载。
 */
@ccclass('BootPage')
export class BootPage extends Component {
  start(): void {
    // TODO(M2): 初始化平台适配层、读取 assets/resources/configs/levels，再跳转 home
  }
}
