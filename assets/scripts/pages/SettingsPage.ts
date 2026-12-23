import { _decorator, Component, Node, director, tween, Vec3 } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { Feedback } from '../app/Feedback';
import { loadedArtCount } from '../ui/PatternArt';
import {
  COLORS,
  canvasRoot,
  clearChildren,
  makeBackground,
  makeButton,
  makeLabel,
  makeNode,
  makeRect,
} from '../ui/UiKit';

const { ccclass } = _decorator;

/**
 * 设置页：音效与振动开关实时生效并落本地存档；
 * 隐私政策入口当前为占位，等待平台隐私协议与法务文案。
 */
@ccclass('SettingsPage')
export class SettingsPage extends Component {
  private content: Node | null = null;

  start(): void {
    const ctx = GameContext.instance;
    ctx.enterPage('settings');
    ctx.analytics.track('settings_enter', {
      sound: ctx.saveData.settings.sound,
      vibration: ctx.saveData.settings.vibration,
    });

    const root = canvasRoot();
    makeBackground(root);
    makeLabel(root, '设置', 48, COLORS.primaryDark, 0, 555);
    makeLabel(root, `版本 0.3.0 · 存档 v${ctx.saveData.version}`, 22, COLORS.muted, 0, 505);
    this.content = makeNode(root, 'settings-content', 720, 780, 0, 60);
    this.render();

    makeLabel(root, this.artStateText(), 20, COLORS.muted, 0, -400);
    makeButton(root, '返回首页', 300, 76, 0, -500, () => {
      Feedback.tap();
      director.loadScene(SceneRoutes.home);
    }, COLORS.primaryDark);
  }

  private render(): void {
    if (!this.content) {
      return;
    }
    clearChildren(this.content);
    const ctx = GameContext.instance;
    const rows: Array<{ key: 'sound' | 'vibration'; title: string; hint: string }> = [
      { key: 'sound', title: '音效', hint: '点击、消除、失败提示音' },
      { key: 'vibration', title: '振动', hint: '消除与失败时短震动' },
    ];

    rows.forEach((row, index) => {
      const y = 260 - index * 170;
      makeRect(this.content as Node, `row-${row.key}`, 620, 140, 0, y, COLORS.card, 20);
      makeLabel(this.content as Node, row.title, 30, COLORS.text, -150, y + 26, 240);
      makeLabel(this.content as Node, row.hint, 20, COLORS.muted, -110, y - 16, 380);
      const on = ctx.saveData.settings[row.key];
      makeButton(
        this.content as Node,
        on ? '已开启' : '已关闭',
        180,
        64,
        200,
        y,
        () => void this.toggle(row.key),
        on ? COLORS.primary : COLORS.muted,
      );
    });

    makeRect(this.content as Node, 'row-privacy', 620, 120, 0, -150, COLORS.card, 20);
    makeLabel(this.content as Node, '隐私政策', 30, COLORS.text, -150, -128, 240);
    makeLabel(this.content as Node, '入口占位，待平台隐私协议接入', 20, COLORS.muted, -100, -172, 420);
    makeButton(this.content as Node, '查看', 160, 60, 200, -150, () => this.showPrivacy(), COLORS.primaryDark);
  }

  private async toggle(key: 'sound' | 'vibration'): Promise<void> {
    const ctx = GameContext.instance;
    const next = !ctx.saveData.settings[key];
    await ctx.replaceSave({
      ...ctx.saveData,
      settings: { ...ctx.saveData.settings, [key]: next },
    });
    ctx.analytics.track('settings_change', { key, value: next });
    // 打开时立刻给一次反馈，让玩家确认开关真的生效
    if (next) {
      if (key === 'sound') {
        Feedback.play('tap');
      } else {
        Feedback.vibrate();
      }
    }
    this.render();
    this.flash(next ? '已开启' : '已关闭');
  }

  private showPrivacy(): void {
    const ctx = GameContext.instance;
    ctx.analytics.track('privacy_click');
    this.flash('隐私政策入口占位，待接入平台协议');
  }

  private artStateText(): string {
    const count = loadedArtCount();
    return count > 0 ? `美术：正式图集已接入 ${count} 种图案` : '美术：几何占位（正式图集待接入）';
  }

  private flash(message: string): void {
    const label = makeLabel(canvasRoot(), message, 24, COLORS.white, 0, -290, 620);
    tween(label.node)
      .delay(0.9)
      .to(0.3, { scale: new Vec3(0.9, 0.9, 1) })
      .call(() => label.node.destroy())
      .start();
  }
}
