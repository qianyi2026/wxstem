import { _decorator, Component } from 'cc';

const { ccclass } = _decorator;

/**
 * 设置页：音效、振动、隐私协议与版本信息。
 * M1 只保留骨架。
 */
@ccclass('SettingsPage')
export class SettingsPage extends Component {
  start(): void {
    // TODO(M2): 读取/写入设置项（走 platform.storage），展示版本号
  }
}
