/**
 * 无头 Chromium 跑浏览器试玩版自检（file://，与双击 index.html 同一运行方式）。
 * 结果从页面里的 <pre id="selftest"> 读取，退出码用于 CI。
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const index = path.join(root, 'web/dist/index.html');
if (!existsSync(index)) {
  console.error('[web:selftest] 请先执行 npm run web:build');
  process.exit(1);
}

const candidates = [
  process.env.CHROME_BIN,
  '/opt/google/chrome/chrome',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].filter(Boolean);
const chrome = candidates.find((bin) => existsSync(bin));
if (!chrome) {
  console.error('[web:selftest] 未找到 Chromium/Chrome');
  process.exit(1);
}

const url = `file://${index}?selftest=1`;
let dom = '';
try {
  dom = execFileSync(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--allow-file-access-from-files',
      '--virtual-time-budget=120000',
      '--dump-dom',
      url,
    ],
    { encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] },
  );
} catch (error) {
  console.error('[web:selftest] Chromium 执行失败：', String(error).slice(0, 400));
  process.exit(1);
}

const match = dom.match(/<pre id="selftest">([\s\S]*?)<\/pre>/);
if (!match) {
  console.error('[web:selftest] 页面未产出自检结果，DOM 片段：');
  console.error(dom.slice(0, 1200));
  process.exit(1);
}

const decode = (text) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const report = JSON.parse(decode(match[1]));
console.log(JSON.stringify(report, null, 2));

const ok = report.levels === 40 && report.valid === 40;
process.exit(ok ? 0 : 2);
