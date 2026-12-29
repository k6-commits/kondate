#!/usr/bin/env node
// Mac のアプリの絵（app/AppIcon.icns）を、スマホアプリと同じ絵（ご飯を盛った茶碗。../mobile/scripts/make-assets.mjs）で作る。
// 配る dmg を開いたときの、うしろの絵（app/disk.png。scripts/release.sh が使う）も作る。
// 作った物はリポジトリに入れておく（ふだんのビルドでは作らない。絵を変えたときだけ実行する）。
//
// 使い方（Playwright の Chromium で描く。Playwright は、このプロジェクトの依存には入れていない）：
//   NODE_PATH=<playwright が入っている node_modules> node scripts/make-icon.mjs
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)('playwright');

const TILE = '#b8511c';
const MARK = '#fbf8f1';
const PATHS = [
  'M129.04,225A56,56 0 1 1 240.96,225Z',
  'M187.07,225A76,76 0 1 1 324.93,225Z',
  'M271.04,225A56,56 0 1 1 382.96,225Z',
  'M92,247H420A164,138 0 0 1 92,247Z',
  'M202,376H310L299,406H213Z',
];

// Mac の絵の決まった形：1024 の真ん中に、角の丸い 824 の地。まわりは透明で、下に影を付ける。
const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs><filter id="shadow" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.3"/></filter></defs>
  <rect x="100" y="100" width="824" height="824" rx="186" fill="${TILE}" filter="url(#shadow)"/>
  <g transform="translate(100 100) scale(${824 / 512})" fill="${MARK}">${PATHS.map((d) => `<path d="${d}"/>`).join('')}</g>
</svg>`;

/** icns の中の名前と、PNG の大きさ（同じ大きさでも、16@2x と 32 のように、別の名前で入れる）。 */
const PARTS = [
  ['icp4', 16],
  ['icp5', 32],
  ['ic11', 32],
  ['ic12', 64],
  ['ic07', 128],
  ['ic13', 256],
  ['ic08', 256],
  ['ic14', 512],
  ['ic09', 512],
  ['ic10', 1024],
];

// dmg の窓（560×380）のうしろの絵。左の［きめとく］から、右の［アプリケーション］へ。場所は、release.sh で置くアイコンの場所（150・410, 190）に合わせる。
const DISK = { width: 560, height: 380 };
const disk = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="${pathToFileURL(join(ROOT, 'node_modules/@fontsource/zen-maru-gothic/700.css'))}">
<style>
  body { margin: 0; width: ${DISK.width}px; height: ${DISK.height}px; background: ${MARK}; color: #2b2622; font: 700 19px/1.4 'Zen Maru Gothic'; text-align: center; }
  p { margin: 0; padding-top: 38px; }
  svg { position: absolute; left: 236px; top: 170px; }
</style>
<p>きめとくを、右のフォルダに移してください</p>
<svg width="88" height="40" viewBox="0 0 88 40" fill="none" stroke="${TILE}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 20H80M64 5L80 20L64 35"/></svg>`;

const browser = await chromium.launch();
const pngs = new Map();
const work = mkdtempSync(join(tmpdir(), 'disk-'));
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const size of new Set(PARTS.map(([, s]) => s))) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${drawing}`);
    pngs.set(size, await page.screenshot({ omitBackground: true }));
  }
  writeFileSync(join(work, 'disk.html'), disk);
  const wide = await browser.newPage({ deviceScaleFactor: 2, viewport: DISK });
  await wide.goto(pathToFileURL(join(work, 'disk.html')).href);
  await wide.evaluate(() => document.fonts.ready);
  await wide.screenshot({ path: join(ROOT, 'app/disk.png') });
} finally {
  await browser.close();
  rmSync(work, { recursive: true });
}

const chunk = (name, body) => {
  const head = Buffer.alloc(8);
  head.write(name, 0, 'latin1');
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
};
const file = join(ROOT, 'app/AppIcon.icns');
const icns = chunk('icns', Buffer.concat(PARTS.map(([name, size]) => chunk(name, pngs.get(size)))));
writeFileSync(file, icns);
console.log(`make-icon: ${file.slice(ROOT.length + 1)}（${Math.round(icns.length / 1024)} KB）`);
