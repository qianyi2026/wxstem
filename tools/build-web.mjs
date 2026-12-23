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

// 2) 图案 SVG：抽象几何（patterns）与拟物小物（trinket）各一套
const readSvg = (dir, pattern) =>
  readdirSync(path.join(root, dir))
    .filter((name) => pattern.test(name))
    .sort()
    .map((name) => ({ name, dir }));

const abstractFiles = readSvg('web/assets/patterns', /^tile_gem\d+_.*\.svg$/);
const trinketFiles = readSvg('web/assets/trinket', /^item_\d+_.*\.svg$/);
const lockedFiles = readSvg('web/assets/collection/icons', /^locked_\d+_.*\.svg$/);

const buildImports = (files, prefix) =>
  files.map((file, index) => `import ${prefix}${index + 1} from '../../../${file.dir}/${file.name}';`).join('\n');
const buildList = (files, prefix) => files.map((_, index) => `${prefix}${index + 1}`).join(', ');
writeFileSync(
  path.join(genDir, 'assets.ts'),
  `// 由 tools/build-web.mjs 生成，勿手改\n` +
    `${buildImports(abstractFiles, 'a')}\n${buildImports(trinketFiles, 't')}\n${buildImports(lockedFiles, 'l')}\n` +
    `export const ABSTRACT_URLS: readonly string[] = [${buildList(abstractFiles, 'a')}];\n` +
    `export const TRINKET_URLS: readonly string[] = [${buildList(trinketFiles, 't')}];\n` +
    `export const COLLECTION_LOCKED_URLS: readonly string[] = [${buildList(lockedFiles, 'l')}];\n`,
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
console.log(`[web] levels=${levelFiles.length} abstract=${abstractFiles.length} trinket=${trinketFiles.length} locked=${lockedFiles.length} app.js=${(bytes / 1024).toFixed(1)}KB -> web/dist`);
