import { _decorator, Component, director } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { COLORS, canvasRoot, makeBackground, makeButton, makeLabel } from '../ui/UiKit';

const { ccclass } = _decorator;

/** 设置页：音效与振动开关落本地存档，其余项后续补充 */
@ccclass('SettingsPage')
export class SettingsPage extends Component {
  start(): void {
    const ctx = GameContext.instance;
    const root = canvasRoot();
    makeBackground(root);
    makeLabel(root, '设置', 48, COLORS.primaryDark, 0, 380);
    makeLabel(root, `版本 0.2.0 · 存档 v${ctx.saveData.version}`, 22, COLORS.muted, 0, 310);

    makeButton(root, `音效：${ctx.saveData.settings.sound ? '开' : '关'}`, 360, 80, 0, 170, () => {
      void this.toggle('sound');
    }, COLORS.primary);
    makeButton(root, `振动：${ctx.saveData.settings.vibration ? '开' : '关'}`, 360, 80, 0, 55, () => {
      void this.toggle('vibration');
    }, COLORS.primary);
    makeButton(root, '返回首页', 300, 76, 0, -260, () => director.loadScene(SceneRoutes.home), COLORS.primaryDark);
  }

  private async toggle(key: 'sound' | 'vibration'): Promise<void> {
    const ctx = GameContext.instance;
    ctx.saveData = {
      ...ctx.saveData,
      settings: { ...ctx.saveData.settings, [key]: !ctx.saveData.settings[key] },
    };
    await ctx.persist();
    director.loadScene(SceneRoutes.settings);
  }
}
