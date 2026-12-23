import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

const CORE_DIR = path.join(import.meta.dirname, '..', 'core', 'src');

const FORBIDDEN_RULES: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: "import 'cc'", pattern: /from\s+['"]cc['"]/ },
  { name: "import 'wx'", pattern: /from\s+['"]wx['"]/ },
  { name: "require('cc')", pattern: /require\s*\(\s*['"]cc['"]\s*\)/ },
  { name: "require('wx')", pattern: /require\s*\(\s*['"]wx['"]\s*\)/ },
  { name: '直接引用全局 wx', pattern: /\bwx\./ },
  { name: '直接引用全局 window', pattern: /\bwindow\./ },
  { name: '直接引用全局 document', pattern: /\bdocument\./ },
];

test('core 层不依赖 cc / wx / 浏览器全局对象', async () => {
  const files = (await readdir(CORE_DIR, { recursive: true }))
    .filter((file) => file.endsWith('.ts'))
    .map((file) => path.join(CORE_DIR, file));

  assert.equal(files.length > 0, true, 'core/src 下没有找到 TS 文件');

  const violations: string[] = [];
  for (const file of files) {
    const source = stripComments(await readFile(file, 'utf8'));
    for (const rule of FORBIDDEN_RULES) {
      if (rule.pattern.test(source)) {
        violations.push(`${path.relative(CORE_DIR, file)} -> ${rule.name}`);
      }
    }
  }

  assert.deepEqual(violations, []);
});

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}
