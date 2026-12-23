import { _decorator, Component, JsonAsset, Node, director, resources, tween, Vec3 } from 'cc';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { paginatePrivacySections } from '../generated/core/index';
import type { PrivacyBlock, PrivacyDocument, PrivacySection } from '../generated/core/index';
import { Feedback } from '../app/Feedback';
import { loadedArtCount } from '../ui/PatternArt';
import {
  COLORS,
  blockInput,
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
  private privacyDoc: PrivacyDocument | null = null;
  private privacyPage = 0;
  private privacyBody: Node | null = null;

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
    blockInput(layer);
    const panel = makeRect(layer, 'privacy-panel', 660, 1100, 0, 0, COLORS.card, 24);
    makeLabel(panel, '隐私政策', 36, COLORS.primaryDark, 0, 510);
    this.privacyBody = makeNode(panel, 'privacy-body', 620, 860, 0, 40);
    this.privacyPage = 0;
    makeButton(panel, '上一页', 170, 60, -200, -500, () => this.turnPrivacyPage(-1), COLORS.primaryDark);
    makeButton(panel, '下一页', 170, 60, 0, -500, () => this.turnPrivacyPage(1), COLORS.primaryDark);
    makeButton(panel, '关闭', 170, 60, 200, -500, () => layer.destroy(), COLORS.muted);

    resources.load('configs/privacy', JsonAsset, (err, asset) => {
      const raw = !err && asset ? asset.json : null;
      const doc = (raw as PrivacyDocument | null) ?? null;
      this.privacyDoc = doc && Array.isArray(doc.sections) ? doc : FALLBACK_PRIVACY;
      this.privacyPage = 0;
      this.renderPrivacyPage();
    });
  }

  private turnPrivacyPage(delta: number): void {
    if (!this.privacyDoc) {
      return;
    }
    const pages = paginatePrivacySections(this.privacyDoc.sections, 1);
    this.privacyPage = Math.min(pages.length - 1, Math.max(0, this.privacyPage + delta));
    this.renderPrivacyPage();
  }

  private renderPrivacyPage(): void {
    if (!this.privacyBody || !this.privacyBody.isValid || !this.privacyDoc) {
      return;
    }
    clearChildren(this.privacyBody);
    const pages = paginatePrivacySections(this.privacyDoc.sections, 1);
    const page = pages[this.privacyPage] ?? [];
    makeLabel(this.privacyBody, this.privacyDoc.title, 24, COLORS.text, 0, 400, 600);
    const updated = this.privacyDoc.meta?.updatedDate ?? '待填写';
    makeLabel(this.privacyBody, `更新日期：${updated}`, 18, COLORS.muted, 0, 372, 600);
    makeLabel(
      this.privacyBody,
      `第 ${this.privacyPage + 1} / ${pages.length} 页`,
      18,
      COLORS.muted,
      0,
      346,
      600,
    );
    let y = 310;
    for (const section of page) {
      y = this.renderPrivacySection(section, y);
    }
  }

  private renderPrivacySection(section: PrivacySection, startY: number): number {
    if (!this.privacyBody) {
      return startY;
    }
    const body = this.privacyBody;
    makeLabel(body, section.title, 22, COLORS.primaryDark, 0, startY, 600);
    let y = startY - 32;
    for (const block of section.blocks) {
      y = this.renderPrivacyBlock(block, y);
    }
    return y - 10;
  }

  private renderPrivacyBlock(block: PrivacyBlock, startY: number): number {
    if (!this.privacyBody) {
      return startY;
    }
    const body = this.privacyBody;
    let y = startY;
    if (block.type === 'paragraph') {
      for (const line of wrapText(block.text ?? '', 30)) {
        makeLabel(body, line, 18, COLORS.text, 0, y, 600);
        y -= 24;
      }
      return y - 8;
    }
    if (block.type === 'list') {
      const items = block.items ?? [];
      items.forEach((item, index) => {
        const prefix = block.ordered === true ? `${index + 1}. ` : '• ';
        const lines = wrapText(`${prefix}${item}`, 30);
        lines.forEach((line) => {
          makeLabel(body, line, 18, COLORS.text, 0, y, 600);
          y -= 23;
        });
      });
      return y - 8;
    }
    if (block.type === 'note') {
      for (const line of wrapText(`提示：${block.text ?? ''}`, 29)) {
        makeLabel(body, line, 18, COLORS.danger, 0, y, 600);
        y -= 24;
      }
      return y - 8;
    }
    // table：表头 + 每行按「｜」拼接，超宽自动折行
    const head = (block.head ?? []).join('｜');
    if (head.length > 0) {
      for (const line of wrapText(head, 38)) {
        makeLabel(body, line, 15, COLORS.primaryDark, 0, y, 600);
        y -= 21;
      }
    }
    for (const row of block.rows ?? []) {
      for (const line of wrapText(row.join('｜'), 38)) {
        makeLabel(body, line, 15, COLORS.text, 0, y, 600);
        y -= 21;
      }
    }
    return y - 8;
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

/** 配置缺失时的兜底文案：明确声明不采集、仅本地存储 */
const FALLBACK_PRIVACY: PrivacyDocument = {
  title: '叠宝石隐私保护指引',
  meta: { updatedDate: '2026-12-23' },
  sections: [
    {
      id: 'fallback',
      title: '一、我们收集的信息',
      blocks: [
        { type: 'paragraph', text: '本游戏不收集、不上传任何个人信息。无账号体系，不要求授权登录。' },
        { type: 'list', ordered: false, items: ['关卡进度、金币、道具与设置仅保存在本机。', '卸载小游戏或清理微信缓存即可删除本地数据。'] },
        { type: 'note', text: '本页为兜底文案，正式内容由 configs/privacy.json 提供。' },
        { type: 'table', head: ['数据项', '是否上传'], rows: [['本地存档', '否']] },
      ],
    },
  ],
};

/** 按字符数折行，避免中文长句超出屏幕 */
function wrapText(text: string, maxChars: number): string[] {
  const value = text.trim();
  if (value.length === 0) {
    return [];
  }
  const lines: string[] = [];
  for (let i = 0; i < value.length; i += maxChars) {
    lines.push(value.slice(i, i + maxChars));
  }
  return lines;
}
