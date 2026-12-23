/**
 * 代码化 UI 小工具：几何占位素材，正式图集导出后替换这里的绘制即可。
 * 交互主色 #178E85；图案按轮廓族区分，方便色弱玩家辨认。
 */
import { BlockInputEvents, Color, Graphics, Label, Node, UITransform, director } from 'cc';

export const COLORS = {
  primary: new Color(0x17, 0x8e, 0x85, 255),
  primaryDark: new Color(0x0f, 0x6b, 0x64, 255),
  bg: new Color(0xf3, 0xf7, 0xf6, 255),
  card: new Color(0xff, 0xff, 0xff, 255),
  text: new Color(0x1d, 0x2b, 0x2a, 255),
  muted: new Color(0x6b, 0x7a, 0x78, 255),
  danger: new Color(0xd9, 0x53, 0x4f, 255),
  gold: new Color(0xf2, 0xb7, 0x05, 255),
  slot: new Color(0xe3, 0xea, 0xe8, 255),
  white: new Color(0xff, 0xff, 0xff, 255),
  overlay: new Color(0x0b, 0x1f, 0x1d, 210),
};

export const PATTERN_COLORS: readonly Color[] = [
  new Color(0x17, 0x8e, 0x85, 255),
  new Color(0x3f, 0xb8, 0xa8, 255),
  new Color(0x7c, 0xc7, 0xb8, 255),
  new Color(0xf2, 0xb7, 0x05, 255),
  new Color(0xe8, 0x83, 0x3a, 255),
  new Color(0xd9, 0x53, 0x4f, 255),
  new Color(0x6c, 0x8c, 0xd5, 255),
  new Color(0x8e, 0x6c, 0xcf, 255),
  new Color(0x4c, 0xaf, 0x50, 255),
];

export function canvasRoot(): Node {
  const scene = director.getScene();
  const canvas = scene ? scene.getChildByName('Canvas') : null;
  return canvas ?? (scene as unknown as Node);
}

export function makeNode(parent: Node, name: string, width: number, height: number, x = 0, y = 0): Node {
  const node = new Node(name);
  node.addComponent(UITransform).setContentSize(width, height);
  node.setPosition(x, y, 0);
  parent.addChild(node);
  return node;
}

export function makeRect(
  parent: Node,
  name: string,
  width: number,
  height: number,
  x: number,
  y: number,
  color: Color,
  radius = 0,
): Node {
  const node = makeNode(parent, name, width, height, x, y);
  const graphics = node.addComponent(Graphics);
  graphics.fillColor = color;
  if (radius > 0) {
    graphics.roundRect(-width / 2, -height / 2, width, height, radius);
  } else {
    graphics.rect(-width / 2, -height / 2, width, height);
  }
  graphics.fill();
  return node;
}

export function makeLabel(
  parent: Node,
  text: string,
  size: number,
  color: Color,
  x: number,
  y: number,
  width = 620,
): Label {
  const node = makeNode(parent, `label-${text}`, width, Math.round(size * 1.5), x, y);
  const label = node.addComponent(Label);
  label.string = text;
  label.fontSize = size;
  label.lineHeight = Math.round(size * 1.3);
  label.color = color;
  label.horizontalAlign = Label.HorizontalAlign.CENTER;
  label.verticalAlign = Label.VerticalAlign.CENTER;
  return label;
}

export function makeButton(
  parent: Node,
  text: string,
  width: number,
  height: number,
  x: number,
  y: number,
  onTap: () => void,
  color: Color = COLORS.primary,
  enabled = true,
): Node {
  const node = makeNode(parent, `btn-${text}`, width, height, x, y);
  const graphics = node.addComponent(Graphics);
  graphics.fillColor = enabled ? color : COLORS.slot;
  graphics.roundRect(-width / 2, -height / 2, width, height, Math.min(18, height / 2));
  graphics.fill();
  makeLabel(node, text, 28, enabled ? COLORS.white : COLORS.muted, 0, 0, width - 20);
  if (enabled) {
    node.on(Node.EventType.TOUCH_END, onTap, node);
  }
  return node;
}

/** 遮罩层拦截输入：阻止点击穿透到下层页面（R2 D-16） */
export function blockInput(node: Node): void {
  node.addComponent(BlockInputEvents);
}

export function makeBackground(parent: Node, color: Color = COLORS.bg): Node {
  return makeRect(parent, 'background', 720, 1280, 0, 0, color);
}

export function clearChildren(node: Node): void {
  node.removeAllChildren();
}

/** 按轮廓族绘制图案占位素材 */
export function drawPattern(graphics: Graphics, pattern: number, size: number, color?: Color): void {
  const fill = color ?? PATTERN_COLORS[(pattern - 1) % PATTERN_COLORS.length] as Color;
  const half = size / 2;
  graphics.fillColor = fill;
  graphics.strokeColor = fill;
  graphics.lineWidth = Math.max(2, size * 0.16);
  const index = ((pattern - 1) % 9) + 1;

  if (index === 1) {
    graphics.roundRect(-half * 0.85, -half * 0.85, half * 1.7, half * 1.7, half * 0.22);
    graphics.fill();
    return;
  }
  if (index === 2) {
    graphics.circle(0, 0, half * 0.92);
    graphics.fill();
    return;
  }
  if (index === 9) {
    // 月牙：粗弧线近似，与正式图 tile_gem09_moon 对应
    graphics.lineWidth = half * 0.5;
    graphics.arc(0, 0, half * 0.62, Math.PI * 0.35, Math.PI * 1.65, false);
    graphics.stroke();
    return;
  }
  if (index === 8) {
    // 水滴：圆底 + 上三角，与正式图 tile_gem08_drop 对应
    graphics.circle(0, -half * 0.2, half * 0.7);
    graphics.fill();
    graphics.moveTo(0, half * 0.95);
    graphics.lineTo(-half * 0.46, half * 0.05);
    graphics.lineTo(half * 0.46, half * 0.05);
    graphics.close();
    graphics.fill();
    return;
  }
  if (index === 6) {
    const arm = half * 0.34;
    graphics.rect(-arm / 2, -half * 0.9, arm, half * 1.8);
    graphics.rect(-half * 0.9, -arm / 2, half * 1.8, arm);
    graphics.fill();
    return;
  }

  const points = polygonPoints(index, half * 0.92);
  graphics.moveTo(points[0] as number, points[1] as number);
  for (let i = 2; i < points.length; i += 2) {
    graphics.lineTo(points[i] as number, points[i + 1] as number);
  }
  graphics.close();
  graphics.fill();
}

export function makePatternNode(parent: Node, pattern: number, size: number, x: number, y: number): Node {
  const node = makeNode(parent, `pattern-${pattern}`, size, size, x, y);
  drawPattern(node.addComponent(Graphics), pattern, size);
  return node;
}

function polygonPoints(index: number, radius: number): number[] {
  // 3 星 / 4 三角 / 5 六边 / 7 菱形，与正式图轮廓族顺序一致
  const sides = index === 3 ? 10 : index === 4 ? 3 : index === 5 ? 6 : 4;
  const points: number[] = [];
  for (let i = 0; i < sides; i += 1) {
    const ratio = index === 3 && i % 2 === 1 ? 0.45 : 1;
    const angle = -Math.PI / 2 + (Math.PI * 2 * i) / sides;
    points.push(Math.cos(angle) * radius * ratio, Math.sin(angle) * radius * ratio);
  }
  return points;
}
