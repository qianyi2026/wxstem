/**
 * 音效与震动反馈：统一读取本地存档里的设置开关。
 *
 * 音频为 tools/gen-sfx.mjs 生成的占位 WAV（assets/resources/audio），
 * 正式音频到位后同名替换即可，无需改调用方。
 */
import { AudioClip, AudioSource, Node, director, resources } from 'cc';
import { GameContext } from './GameContext';

export type SfxName = 'tap' | 'pick' | 'match' | 'fail' | 'win';

class FeedbackService {
  private readonly clips = new Map<SfxName, AudioClip>();
  private readonly loading = new Set<SfxName>();
  private source: AudioSource | null = null;

  /** 播放短音效；音效关闭时直接返回 */
  play(name: SfxName): void {
    if (!GameContext.instance.saveData.settings.sound) {
      return;
    }
    const cached = this.clips.get(name);
    if (cached) {
      this.playClip(cached);
      return;
    }
    if (this.loading.has(name)) {
      return;
    }
    this.loading.add(name);
    resources.load(`audio/${name}`, AudioClip, (err, clip) => {
      this.loading.delete(name);
      if (err || !clip) {
        return;
      }
      this.clips.set(name, clip);
      if (GameContext.instance.saveData.settings.sound) {
        this.playClip(clip);
      }
    });
  }

  /** 短震动；震动关闭或平台不支持时静默忽略 */
  vibrate(): void {
    if (!GameContext.instance.saveData.settings.vibration) {
      return;
    }
    void GameContext.instance.platform.vibrateShort().catch(() => undefined);
  }

  /** 按钮点击的通用反馈（设置页试听也走这里） */
  tap(): void {
    this.play('tap');
    this.vibrate();
  }

  private playClip(clip: AudioClip): void {
    const source = this.ensureSource();
    if (source) {
      source.playOneShot(clip, 0.9);
    }
  }

  private ensureSource(): AudioSource | null {
    if (this.source && this.source.isValid) {
      return this.source;
    }
    const scene = director.getScene();
    if (!scene) {
      return null;
    }
    const node = new Node('sfx');
    scene.addChild(node);
    this.source = node.addComponent(AudioSource);
    return this.source;
  }
}

export const Feedback = new FeedbackService();
