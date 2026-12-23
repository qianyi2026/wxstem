/**
 * 浏览器试玩版构建：把 core / platform 的纯 TS 逻辑打进一个 IIFE。
 *
 * - 40 关 JSON 与 9 张图案 SVG 在构建期生成 import，由 esbuild 内联（SVG -> data URL）；
 * - 产物只有 index.html + app.js + README.md，双击 index.html（file://）即可玩；
 * - 不打 node_modules、不引入 Cocos。
 */
import { build } from 'esbuild';
import { mkdirSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'web/dist');
const genDir = path.join(root, 'web/src/generated');

mkdirSync(genDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

// 1) 关卡清单
const levelFiles = readdirSync(path.join(root, 'configs/levels'))
  .filter((name) => /^level-\d{3}\.json$/.test(name))
  .sort();
const levelImports = levelFiles
  .map((name, index) => `import l${index + 1} from '../../../configs/levels/${name}';`)
  .join('\n');
const levelList = levelFiles.map((_, index) => `l${index + 1}`).join(', ');
writeFileSync(
  path.join(genDir, 'levels.ts'),
  `// 由 tools/build-web.mjs 生成，勿手改\n${levelImports}\nexport const LEVELS = [${levelList}];\n`,
);

// 2) 图案 SVG（1..9）
const svgFiles = readdirSync(path.join(root, 'web/assets/patterns'))
  .filter((name) => /^tile_gem\d+_.*\.svg$/.test(name))
  .sort();
const svgImports = svgFiles.map((name, index) => `import p${index + 1} from '../../../web/assets/patterns/${name}';`).join('\n');
const svgList = svgFiles.map((_, index) => `p${index + 1}`).join(', ');
writeFileSync(
  path.join(genDir, 'assets.ts'),
  `// 由 tools/build-web.mjs 生成，勿手改\n${svgImports}\nexport const PATTERN_URLS: readonly string[] = [${svgList}];\n`,
);

// 3) 打包
const result = await build({
  entryPoints: [path.join(root, 'web/src/main.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2019'],
  platform: 'browser',
  outfile: path.join(outDir, 'app.js'),
  loader: { '.json': 'json', '.svg': 'dataurl' },
  logLevel: 'warning',
  metafile: true,
});

// 4) 静态文件
copyFileSync(path.join(root, 'web/index.html'), path.join(outDir, 'index.html'));
copyFileSync(path.join(root, 'web/README.md'), path.join(outDir, 'README.md'));

const bytes = Object.values(result.metafile.outputs)[0]?.bytes ?? 0;
console.log(`[web] levels=${levelFiles.length} patterns=${svgFiles.length} app.js=${(bytes / 1024).toFixed(1)}KB -> web/dist`);
