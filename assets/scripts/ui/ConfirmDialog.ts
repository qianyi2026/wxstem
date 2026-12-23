/**
 * 通用二次确认遮罩：用于局内退出等会丢失进度的操作（TC-UI-009）。
 * 不切换场景，只覆盖当前页面。
 */
import { Node } from 'cc';
import { COLORS, blockInput, canvasRoot, makeButton, makeLabel, makeRect } from './UiKit';

export interface ConfirmOptions {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly onConfirm: () => void;
  readonly onCancel?: () => void;
}

export function showConfirm(options: ConfirmOptions): Node {
  const root = canvasRoot();
  const layer = makeRect(root, 'confirm-mask', 720, 1280, 0, 0, COLORS.overlay);
  blockInput(layer);
  const panel = makeRect(layer, 'confirm-panel', 580, 360, 0, 0, COLORS.card, 24);
  makeLabel(panel, options.title, 36, COLORS.primaryDark, 0, 110);
  makeLabel(panel, options.message, 24, COLORS.muted, 0, 40, 500);

  const close = (): void => {
    layer.destroy();
  };
  makeButton(panel, options.confirmLabel ?? '确认', 400, 76, 0, -50, () => {
    close();
    options.onConfirm();
  }, COLORS.primary);
  makeButton(panel, options.cancelLabel ?? '取消', 400, 68, 0, -140, () => {
    close();
    options.onCancel?.();
  }, COLORS.muted);
  return layer;
}
