#!/usr/bin/env node
// アプリの絵と音を、元の絵（../prototype/public-pwa/icons/icon.svg：ご飯を盛った茶碗）から作る。
// 作った物はリポジトリに入れておく（ふだんのビルドでは作らない。絵や音を変えたときだけ実行する）。
//
// 使い方（Playwright の Chromium で描く。Playwright は、このプロジェクトの依存には入れていない）：
//   NODE_PATH=<playwright が入っている node_modules> node scripts/make-assets.mjs
//
// 作るもの：
//   Android  drawable/ic_mark.xml（ホーム画面のアイコンの絵。色なしのアイコンにも使う）・drawable/ic_notice.xml（通知の白い絵）・
//            drawable/splash_icon.xml（起動の絵）・raw/timer.wav
//   iPhone   Assets.xcassets/AppIcon（1024×1024。明るい・暗い・色なし）・LaunchIcon（起動の絵）・timer.wav
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RES = join(ROOT, 'android/app/src/main/res');
const IOS = join(ROOT, 'ios/App/App');
const SOURCE = resolve(ROOT, '../prototype/public-pwa/icons/icon.svg');

const TILE = '#b8511c';
const MARK = '#fbf8f1';

/** 元の絵（512×512）の茶碗を、切り抜き（clipPath）を使わずに書いた物。Android の絵は、どの端末でもこの書き方で出る。 */
const PATHS = [
  // ご飯：下（y=225）で切った、3つの円。
  'M129.04,225A56,56 0 1 1 240.96,225Z',
  'M187.07,225A76,76 0 1 1 324.93,225Z',
  'M271.04,225A56,56 0 1 1 382.96,225Z',
  // 茶碗と、その足。
  'M92,247H420A164,138 0 0 1 92,247Z',
  'M202,376H310L299,406H213Z',
];

const svg = readFileSync(SOURCE, 'utf8');
for (const part of ['cx="185" cy="223" r="56"', 'cx="256" cy="193" r="76"', 'cx="327" cy="223" r="56"', 'M92 247H420A164 138 0 0 1 92 247Z', 'M202 376H310L299 406H213Z']) {
  if (!svg.includes(part)) throw new Error(`元の絵が変わっています（${part} がない）。PATHS も直してください。`);
}

const write = (file, body) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
  console.log(`make-assets: ${file.slice(ROOT.length + 1)}`);
};

// ---- Android の絵（ベクター） ----
const NOTE = '<!-- scripts/make-assets.mjs が作る（手で直さない）。 -->';
const group = (scale, dx, dy, fill) =>
  [
    `    <group android:scaleX="${scale}" android:scaleY="${scale}" android:translateX="${dx}" android:translateY="${dy}">`,
    ...PATHS.map((d) => `        <path android:fillColor="${fill}" android:pathData="${d}" />`),
    '    </group>',
  ].join('\n');
const vector = (size, body) => `<?xml version="1.0" encoding="utf-8"?>
${NOTE}
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}dp"
    android:height="${size}dp"
    android:viewportWidth="${size}"
    android:viewportHeight="${size}">
${body}
</vector>
`;

// ホーム画面のアイコン：108dp のうち、見えるのは真ん中の 72dp。
write(join(RES, 'drawable/ic_mark.xml'), vector(108, group(72 / 512, 18, 18, MARK)));
// 通知の絵：24dp。白い形だけ（色はスマホが付ける）。
const small = 20 / 328;
write(join(RES, 'drawable/ic_notice.xml'), vector(24, group(small.toFixed(5), (2 - 92 * small).toFixed(3), (12 - 261.5 * small).toFixed(3), '#FFFFFF')));
// 起動の絵：288dp のうち、真ん中の直径 192dp の円の中だけが見える。角の丸い地に茶碗。
const T = 128;
const at = (288 - T) / 2;
const r = 28;
const tile = `M${at + r},${at}h${T - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${T - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${T - 2 * r}a${r},${r} 0 0 1 -${r},-${r}v-${T - 2 * r}a${r},${r} 0 0 1 ${r},-${r}Z`;
write(join(RES, 'drawable/splash_icon.xml'), vector(288, `    <path android:fillColor="${TILE}" android:pathData="${tile}" />\n${group(T / 512, at, at, MARK)}`));

// ---- 料理のタイマーの音（「ピピピッ」を5回。画面の中で鳴らす音（../prototype/src/ui/alarm.ts）と同じ） ----
function timerWav() {
  const rate = 11025;
  const loop = 1.3;
  const times = 5;
  const beeps = [0, 0.17, 0.34];
  const length = 0.11;
  const n = Math.round(rate * loop * times);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = (i / rate) % loop;
    const start = beeps.find((s) => t >= s && t < s + length);
    if (start === undefined) continue;
    const edge = Math.min(1, (t - start) / 0.008, (start + length - t) / 0.02);
    const wave = Math.sin(2 * Math.PI * 1318 * t) + 0.35 * Math.sin(2 * Math.PI * 2637 * t);
    b.writeInt16LE(Math.round(wave * edge * 0.62 * 32767), 44 + i * 2);
  }
  return b;
}
const wav = timerWav();
write(join(RES, 'raw/timer.wav'), wav);
write(join(IOS, 'timer.wav'), wav);

// ---- iPhone の絵（PNG） ----
let playwright;
try {
  playwright = createRequire(import.meta.url)('playwright');
} catch {
  console.error('make-assets: playwright が見つかりません（iPhone の PNG は作っていません）。NODE_PATH に playwright の入った node_modules を指定して実行してください。');
  process.exit(1);
}
const drawing = (tileFill, markFill, rx) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${rx}" fill="${tileFill}"/><g fill="${markFill}">${PATHS.map((d) => `<path d="${d}"/>`).join('')}</g></svg>`;
const ICON = 'Assets.xcassets/AppIcon.appiconset';
const LAUNCH = 'Assets.xcassets/LaunchIcon.imageset';
const PNGS = [
  // 角の丸めは iPhone が付ける。透明は使えない。
  { file: `${ICON}/icon.png`, size: 1024, body: drawing(TILE, MARK, 0) },
  { file: `${ICON}/icon-dark.png`, size: 1024, body: drawing('#7a3411', '#f3ead9', 0) },
  { file: `${ICON}/icon-tinted.png`, size: 1024, body: drawing('#1b1b1b', '#e6e6e6', 0) },
  ...[1, 2, 3].map((x) => ({ file: `${LAUNCH}/launch@${x}x.png`, size: 128 * x, body: drawing(TILE, MARK, 112), clear: true })),
];
const browser = await playwright.chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const { file, size, body, clear } of PNGS) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${body}`);
    write(join(IOS, file), await page.screenshot({ omitBackground: clear === true }));
  }
} finally {
  await browser.close();
}
const info = { author: 'xcode', version: 1 };
const luminosity = (value) => [{ appearance: 'luminosity', value }];
const icon = (filename, appearances) => ({ ...(appearances ? { appearances } : {}), filename, idiom: 'universal', platform: 'ios', size: '1024x1024' });
const pretty = (v) => `${JSON.stringify(v, null, 2)}\n`;
write(join(IOS, `${ICON}/Contents.json`), pretty({ images: [icon('icon.png'), icon('icon-dark.png', luminosity('dark')), icon('icon-tinted.png', luminosity('tinted'))], info }));
write(join(IOS, `${LAUNCH}/Contents.json`), pretty({ images: [1, 2, 3].map((x) => ({ filename: `launch@${x}x.png`, idiom: 'universal', scale: `${x}x` })), info }));
const rgb = (hex) => {
  const [red, green, blue] = [1, 3, 5].map((i) => `0x${hex.slice(i, i + 2).toUpperCase()}`);
  return { 'color-space': 'srgb', components: { alpha: '1.000', red, green, blue } };
};
write(
  join(IOS, 'Assets.xcassets/Window.colorset/Contents.json'),
  pretty({ colors: [{ color: rgb('#e7e3db'), idiom: 'universal' }, { appearances: luminosity('dark'), color: rgb('#141210'), idiom: 'universal' }], info }),
);
