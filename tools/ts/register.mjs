/**
 * Node 的 TS 运行辅助：注册一个 resolve 钩子。
 *
 * 为什么要它：
 * - core / platform 源码使用无扩展名相对导入（Cocos Creator 的写法）；
 * - Node 原生 ESM 不解析无扩展名路径，也不做目录 index 补全；
 * - 钩子只把相对路径补成 .ts，类型擦除交给 Node 自带能力。
 * 这样同一份源码既能进 Creator，也能在 Node 里跑测试与 CLI。
 */
import { register } from 'node:module';

register('./resolve.mjs', import.meta.url);
