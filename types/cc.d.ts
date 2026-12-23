/**
 * 最小 cc 类型声明：只用于本机 `npm run typecheck:assets` 静态检查页面脚本。
 * Creator 编辑器编译时使用引擎自带类型，本文件不参与构建。
 */
declare module 'cc' {
  export class Vec3 {
    constructor(x?: number, y?: number, z?: number);
    x: number;
    y: number;
    z: number;
  }

  export class Color {
    constructor(r?: number, g?: number, b?: number, a?: number);
  }

  export class Component {
    readonly node: Node;
    readonly isValid: boolean;
    enabled: boolean;
    addComponent<T>(type: new (...args: any[]) => T): T;
    getComponent<T>(type: new (...args: any[]) => T): T | null;
    scheduleOnce(callback: () => void, delay?: number): void;
  }

  export class BlockInputEvents {}

  export class Node {
    constructor(name?: string);
    name: string;
    active: boolean;
    readonly isValid: boolean;
    readonly position: Vec3;
    static EventType: { TOUCH_END: string; TOUCH_START: string };
    addChild(node: Node): void;
    getChildByName(name: string): Node | null;
    addComponent<T>(type: new (...args: any[]) => T): T;
    getComponent<T>(type: new (...args: any[]) => T): T | null;
    removeAllChildren(): void;
    setPosition(x: number, y: number, z?: number): void;
    setScale(x: number, y: number, z?: number): void;
    on(type: string, callback: (...args: any[]) => void, target?: unknown): void;
    destroy(): void;
  }

  export class UITransform extends Component {
    setContentSize(width: number, height: number): void;
  }

  export class Graphics extends Component {
    fillColor: Color;
    strokeColor: Color;
    lineWidth: number;
    clear(): void;
    rect(x: number, y: number, width: number, height: number): void;
    roundRect(x: number, y: number, width: number, height: number, radius: number): void;
    circle(x: number, y: number, radius: number): void;
    arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise?: boolean): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    close(): void;
    fill(): void;
    stroke(): void;
  }

  export class Label extends Component {
    string: string;
    fontSize: number;
    lineHeight: number;
    color: Color;
    horizontalAlign: number;
    verticalAlign: number;
    static HorizontalAlign: { CENTER: number; LEFT: number; RIGHT: number };
    static VerticalAlign: { CENTER: number; TOP: number; BOTTOM: number };
  }

  export class Sprite extends Component {
    spriteFrame: SpriteFrame | null;
    sizeMode: number;
    static SizeMode: { CUSTOM: number; TRIMMED: number; RAW: number };
  }

  export class SpriteFrame {}

  export class AudioClip {}

  export class AudioSource extends Component {
    playOneShot(clip: AudioClip, volumeScale?: number): void;
  }

  export class UIOpacity extends Component {
    opacity: number;
  }

  export class JsonAsset {
    json: unknown;
  }

  export class Scene extends Node {}

  export const director: {
    getScene(): Scene | null;
    loadScene(name: string): boolean;
  };

  export const resources: {
    load<T>(path: string, type: new (...args: any[]) => T, onComplete: (err: Error | null, asset: T) => void): void;
  };

  export interface Tween<T> {
    to(duration: number, props: Partial<Record<keyof T | string, unknown>>): Tween<T>;
    delay(duration: number): Tween<T>;
    call(callback: () => void): Tween<T>;
    start(): Tween<T>;
  }

  export function tween<T>(target: T): Tween<T>;

  export const _decorator: {
    ccclass: (name?: string) => any;
  };
}
