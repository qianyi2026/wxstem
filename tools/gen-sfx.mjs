#!/usr/bin/env node
/**
 * 生成代码音效（占位）：正式音频资源到位前，保证音效开关有真实可听效果。
 * 输出 16bit 单声道 22050Hz WAV 到 assets/resources/audio/。
 * 用法：node tools/gen-sfx.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const RATE = 22050;
const OUT = path.resolve(import.meta.dirname, '..', 'assets', 'resources', 'audio');

/** @param {(t:number)=>number} sample */
function encode(sample, seconds, volume = 0.35) {
  const total = Math.floor(RATE * seconds);
  const data = Buffer.alloc(total * 2);
  for (let i = 0; i < total; i += 1) {
    const t = i / RATE;
    // 简单包络：起音 5ms，之后指数衰减，避免爆音
    const attack = Math.min(1, t / 0.005);
    const decay = Math.exp(-t * 6);
    const value = Math.max(-1, Math.min(1, sample(t) * volume * attack * decay));
    data.writeInt16LE(Math.round(value * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const sine = (freq) => (t) => Math.sin(2 * Math.PI * freq * t);

const SFX = {
  tap: encode(sine(880), 0.06, 0.22),
  pick: encode((t) => Math.sin(2 * Math.PI * (520 + t * 2400) * t), 0.11, 0.28),
  match: encode(
    (t) => Math.sin(2 * Math.PI * (t < 0.08 ? 990 : 1320) * t),
    0.2,
    0.34,
  ),
  fail: encode((t) => Math.sin(2 * Math.PI * (260 - t * 420) * t), 0.32, 0.32),
  win: encode(
    (t) => {
      const notes = [523, 659, 784, 1047];
      const index = Math.min(notes.length - 1, Math.floor(t / 0.09));
      return Math.sin(2 * Math.PI * notes[index] * t);
    },
    0.42,
    0.32,
  ),
};

await mkdir(OUT, { recursive: true });
for (const [name, buffer] of Object.entries(SFX)) {
  const target = path.join(OUT, `${name}.wav`);
  await writeFile(target, buffer);
  console.log(`[gen-sfx] ${path.relative(process.cwd(), target)} ${buffer.length} B`);
}
