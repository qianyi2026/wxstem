/**
 * 图案渲染：优先使用正式图集，缺失时回退到 UiKit 的几何占位。
 *
 * 素材约定：
 * - 阿乐导出的正式素材放在 /home/trae/diebaoshi/art-final/；
 * - 执行 `npm run art:sync` 按 pattern-N.png / pattern-N-slot.png 拷入 assets/resources/art/；
 * - 运行时按 `art/pattern-N[-slot]/spriteFrame` 加载 SpriteFrame，失败即占位。
 */
import { Graphics, Node, Sprite, SpriteFrame, UITransform, resources } from 'cc';
import { drawPattern } from './UiKit';

const PATTERN_FAMILIES = 9;
export type PatternVariant = 'board' | 'slot';

interface PendingEntry {
  readonly node: Node;
  readonly size: number;
}

const frames = new Map<string, SpriteFrame>();
const missing = new Set<string>();
const pending = new Map<string, PendingEntry[]>();

/** 图案 -> 图集索引（1..9） */
export function artIndex(pattern: number): number {
  return ((pattern - 1) % PATTERN_FAMILIES) + 1;
}

export function artPath(pattern: number, variant: PatternVariant = 'board'): string {
  const suffix = variant === 'slot' ? '-slot' : '';
  return `art/pattern-${artIndex(pattern)}${suffix}/spriteFrame`;
}

/** 已成功加载的棋盘图数量（0 表示当前全部为几何占位） */
export function loadedArtCount(): number {
  let count = 0;
  for (const key of frames.keys()) {
    if (key.endsWith(':board')) {
      count += 1;
    }
  }
  return count;
}

/** 启动页调用：预先探测/加载 9 种图案，让设置页能显示真实图集状态 */
export function preloadPatternArt(): void {
  for (let index = 1; index <= PATTERN_FAMILIES; index += 1) {
    ensureFrame(index, 'board');
    ensureFrame(index, 'slot');
  }
}

/**
 * 在节点上绘制图案：先画占位保证首帧可见，正式图异步加载成功后原地替换。
 * slot 图缺失时自动回退到棋盘图，再缺失才用几何占位。
 */
export function renderPattern(node: Node, pattern: number, size: number, variant: PatternVariant = 'board'): void {
  const index = artIndex(pattern);
  const key = frameKey(index, variant);
  const frame = frames.get(key);
  if (frame) {
    applySprite(node, frame, size);
    return;
  }
  drawFallback(node, pattern, size);
  if (missing.has(key)) {
    return;
  }
  const waiting = pending.get(key);
  if (waiting) {
    waiting.push({ node, size });
    return;
  }
  const entries: PendingEntry[] = [{ node, size }];
  pending.set(key, entries);
  startLoad(index, variant, entries);
}

function frameKey(index: number, variant: PatternVariant): string {
  return `${index}:${variant}`;
}

function ensureFrame(index: number, variant: PatternVariant): void {
  const key = frameKey(index, variant);
  if (frames.has(key) || missing.has(key) || pending.has(key)) {
    return;
  }
  const entries: PendingEntry[] = [];
  pending.set(key, entries);
  startLoad(index, variant, entries);
}

function startLoad(index: number, variant: PatternVariant, entries: PendingEntry[]): void {
  const key = frameKey(index, variant);
  const suffix = variant === 'slot' ? '-slot' : '';
  resources.load(`art/pattern-${index}${suffix}/spriteFrame`, SpriteFrame, (err, loaded) => {
    pending.delete(key);
    if (err || !loaded) {
      missing.add(key);
      if (variant === 'slot') {
        for (const entry of entries) {
          if (entry.node.isValid) {
            renderPattern(entry.node, index, entry.size, 'board');
          }
        }
      }
      return;
    }
    frames.set(key, loaded);
    for (const entry of entries) {
      if (entry.node.isValid) {
        applySprite(entry.node, loaded, entry.size);
      }
    }
  });
}

function drawFallback(node: Node, pattern: number, size: number): void {
  const sprite = node.getComponent(Sprite);
  if (sprite) {
    sprite.enabled = false;
  }
  let graphics = node.getComponent(Graphics);
  if (!graphics) {
    graphics = node.addComponent(Graphics);
  }
  graphics.clear();
  drawPattern(graphics, pattern, size);
  node.getComponent(UITransform)?.setContentSize(size, size);
}

function applySprite(node: Node, frame: SpriteFrame, size: number): void {
  const graphics = node.getComponent(Graphics);
  if (graphics) {
    graphics.enabled = false;
  }
  let sprite = node.getComponent(Sprite);
  if (!sprite) {
    sprite = node.addComponent(Sprite);
  }
  sprite.enabled = true;
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.spriteFrame = frame;
  node.getComponent(UITransform)?.setContentSize(size, size);
}
