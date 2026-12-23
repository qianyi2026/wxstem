import { _decorator, Component, JsonAsset, Node, director, resources, tween, Vec3 } from 'cc';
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
 * 隐私政策以遮罩层展示 configs/privacy.json 的可配置文案（R1 D-06）。
 */
@ccclass('SettingsPage')
export class SettingsPage extends Component {
  private content: Node | null = null;

  start(): void {
    const ctx = GameContext.instance;
    ctx.enterPage('settings');
    ctx.analytics.track('settings_enter', {
      sound: ctx.saveData.settings.sound,
      vibrate: ctx.saveData.settings.vibrate,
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
    const rows: Array<{ key: 'sound' | 'vibrate'; title: string; hint: string }> = [
      { key: 'sound', title: '音效', hint: '点击、消除、失败提示音' },
      { key: 'vibrate', title: '振动', hint: '消除与失败时短震动' },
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
    makeLabel(this.content as Node, '本游戏不采集、不上传任何个人信息', 20, COLORS.muted, -100, -172, 420);
    makeButton(this.content as Node, '查看', 160, 60, 200, -150, () => this.showPrivacy(), COLORS.primaryDark);
  }

  private async toggle(key: 'sound' | 'vibrate'): Promise<void> {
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
    const root = canvasRoot();
    const layer = makeRect(root, 'privacy-mask', 720, 1280, 0, 0, COLORS.overlay);
    const panel = makeRect(layer, 'privacy-panel', 640, 980, 0, 0, COLORS.card, 24);
    makeLabel(panel, '隐私政策', 38, COLORS.primaryDark, 0, 440);
    const body = makeNode(panel, 'privacy-body', 600, 780, 0, -20);

    resources.load('configs/privacy', JsonAsset, (err, asset) => {
      if (body && body.isValid) {
        clearChildren(body);
        const config = !err && asset ? (asset.json as PrivacyConfig | null) : null;
        this.renderPrivacy(body, config);
      }
    });
    makeButton(panel, '关闭', 300, 70, 0, -455, () => layer.destroy(), COLORS.primaryDark);
  }

  private renderPrivacy(body: Node, config: PrivacyConfig | null): void {
    const data = config ?? FALLBACK_PRIVACY;
    makeLabel(body, data.title, 26, COLORS.text, 0, 330, 580);
    makeLabel(body, `更新日期：${data.updatedAt}`, 20, COLORS.muted, 0, 295, 580);
    let y = 250;
    for (const section of data.sections) {
      makeLabel(body, section.heading, 22, COLORS.primaryDark, 0, y, 580);
      y -= 32;
      for (const line of section.lines) {
        makeLabel(body, line, 20, COLORS.text, 0, y, 580);
        y -= 28;
      }
      y -= 10;
    }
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

interface PrivacySection {
  readonly heading: string;
  readonly lines: readonly string[];
}

interface PrivacyConfig {
  readonly title: string;
  readonly updatedAt: string;
  readonly sections: readonly PrivacySection[];
}

/** 配置缺失时的兜底文案：明确声明不采集、仅本地存储 */
const FALLBACK_PRIVACY: PrivacyConfig = {
  title: '叠宝石隐私保护指引',
  updatedAt: '2026-12-23',
  sections: [
    { heading: '一、我们收集的信息', lines: ['本游戏不收集、不上传任何个人信息。', '无账号体系，不要求授权登录。'] },
    { heading: '二、信息的存储', lines: ['关卡进度、金币、道具与设置仅保存在本机。'] },
    { heading: '三、你的权利', lines: ['卸载小游戏或清理微信缓存即可删除本地数据。'] },
  ],
};
