/**
 * 消除特效：播放阿乐导出的 fx_match_burst 帧序列。
 * 素材缺失时返回 false，由调用方回退到图案残影动画。
 */
import { Node, Sprite, SpriteFrame, UITransform, resources, tween } from 'cc';

const FRAME_COUNT = 8;
const FRAME_INTERVAL = 0.035;

const frames: Array<SpriteFrame | null> = new Array<SpriteFrame | null>(FRAME_COUNT).fill(null);
let requested = false;

/** 局内开始时预加载，避免首次消除卡帧 */
export function preloadMatchFx(): void {
  if (requested) {
    return;
  }
  requested = true;
  for (let index = 0; index < FRAME_COUNT; index += 1) {
    resources.load(`art/fx/match-burst-${index}/spriteFrame`, SpriteFrame, (err, frame) => {
      if (!err && frame) {
        frames[index] = frame;
      }
    });
  }
}

export function hasMatchFx(): boolean {
  return frames.every((frame) => frame !== null);
}

/** 在指定父节点坐标播放一次消除特效，返回是否成功播放 */
export function playMatchFx(parent: Node, x: number, y: number, size: number): boolean {
  if (!hasMatchFx()) {
    return false;
  }
  const node = new Node('match-fx');
  node.addComponent(UITransform).setContentSize(size * 2.2, size * 2.2);
  node.setPosition(x, y, 0);
  parent.addChild(node);

  const sprite = node.addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.spriteFrame = frames[0] as SpriteFrame;

  let sequence = tween(node);
  for (let index = 1; index < FRAME_COUNT; index += 1) {
    const frame = frames[index] as SpriteFrame;
    sequence = sequence.delay(FRAME_INTERVAL).call(() => {
      if (sprite.isValid) {
        sprite.spriteFrame = frame;
      }
    });
  }
  sequence.delay(FRAME_INTERVAL).call(() => node.destroy()).start();
  return true;
}
