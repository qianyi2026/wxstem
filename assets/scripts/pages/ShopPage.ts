import { _decorator, Component, Node, director, tween, Vec3 } from 'cc';
import { ActionLock, SHOP_ITEMS, itemCount, purchaseItem } from '../generated/core/index';
import type { ShopItem } from '../generated/core/index';
import { SceneRoutes } from '../app/SceneRoutes';
import { GameContext } from '../app/GameContext';
import { Feedback } from '../app/Feedback';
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
 * 金币商店：用通关累计金币购买局内道具。
 * 购买直接扣本地存档金币并增加库存，道具在局内优先于激励视频使用。
 */
@ccclass('ShopPage')
export class ShopPage extends Component {
  private content: Node | null = null;
  private readonly purchaseLock = new ActionLock();

  start(): void {
    const ctx = GameContext.instance;
    ctx.enterPage('shop');
    ctx.analytics.track('shop_enter', { coins: ctx.saveData.coins });

    const root = canvasRoot();
    makeBackground(root);
    makeLabel(root, '金币商店', 48, COLORS.primaryDark, 0, 555);
    this.content = makeNode(root, 'shop-content', 720, 900, 0, 60);
    this.render();

    makeLabel(root, '金币来源：首通 20/30/40，重玩通关固定 10', 22, COLORS.muted, 0, -360);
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
    makeLabel(this.content, `当前金币 ${ctx.saveData.coins}`, 30, COLORS.gold, 0, 380);

    const startY = 230;
    const gap = 190;
    SHOP_ITEMS.forEach((item, index) => {
      const y = startY - index * gap;
      makeRect(this.content as Node, `card-${item.id}`, 620, 168, 0, y, COLORS.card, 20);
      makeLabel(this.content as Node, item.name, 32, COLORS.primaryDark, 0, y + 48);
      makeLabel(this.content as Node, item.desc, 22, COLORS.muted, 0, y + 10, 560);
      makeLabel(this.content as Node, `已拥有 ${itemCount(ctx.saveData, item.item)}`, 20, COLORS.muted, -180, y - 52, 240);
      const affordable = ctx.saveData.coins >= item.price;
      makeButton(
        this.content as Node,
        `${item.price} 金币`,
        220,
        62,
        165,
        y - 52,
        () => void this.buy(item),
        affordable ? COLORS.primary : COLORS.muted,
        affordable,
      );
    });
  }

  private async buy(item: ShopItem): Promise<void> {
    // 同帧重复点击只生效一次（R2 D-17）
    if (!this.purchaseLock.tryAcquire()) {
      return;
    }
    try {
      await this.purchase(item);
    } finally {
      this.purchaseLock.release();
    }
  }

  private async purchase(item: ShopItem): Promise<void> {
    const ctx = GameContext.instance;
    const result = purchaseItem(ctx.saveData, item.id);
    if (!result.ok) {
      this.flash(result.reason === 'not_enough_coins' ? `金币不足，还差 ${item.price - ctx.saveData.coins}` : result.reason === 'item_full' ? '该道具已达上限 99' : '商品不存在');
      return;
    }
    // 购买结果先落内存再写盘；写盘失败不阻断、提示后下次写入继续尝试（R3）
    const saved = await ctx.replaceSave(result.save);
    Feedback.play('match');
    Feedback.vibrate();
    ctx.analytics.track('shop_purchase', {
      item: item.id,
      price: result.spent ?? item.price,
      coins: result.save.coins,
      owned: itemCount(result.save, item.item),
      saveOk: saved,
    });
    this.flash(saved ? `已购买 ${item.name}` : `已购买 ${item.name}；存档保存失败，稍后自动重试`);
    this.render();
  }

  private flash(message: string): void {
    const label = makeLabel(canvasRoot(), message, 26, COLORS.white, 0, -300, 620);
    tween(label.node)
      .delay(1)
      .to(0.3, { scale: new Vec3(0.9, 0.9, 1) })
      .call(() => label.node.destroy())
      .start();
  }
}
