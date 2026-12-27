#!/usr/bin/env node
// アプリに入れる画面（dist/）の検査。どれか1つでも外れたら、失敗で終わる（npm run build の終わりに走る）。
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

const problems = [];
const must = (ok, message) => {
  if (!ok) problems.push(message);
};

const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => join(e.parentPath, e.name));
const names = files.map((f) => relative(DIST, f));
const ext = (e) => names.filter((n) => n.endsWith(e));

const html = readFileSync(join(DIST, 'index.html'), 'utf8');
// 画面の部品は、すべてアプリの中から読む（インターネットなしで開ける）。
must(!/(?:src|href)="(?:https?:)?\/\//.test(html), 'index.html が、アプリの外のファイルを読んでいます。');
must(names.includes('unsupported.html'), 'unsupported.html がありません。');

const css = ext('.css').map((n) => readFileSync(join(DIST, n), 'utf8')).join('\n');
must(!/url\(["']?(?:https?:)?\/\//.test(css), 'CSS が、アプリの外のファイルを読んでいます。');
must(!/@import/.test(css), 'CSS に @import が残っています。');
for (const family of ['BIZ UDPGothic', 'Zen Maru Gothic']) must(css.includes(family), `書体 ${family} が入っていません。`);
must(ext('.woff2').length > 400, `書体のファイルが足りません（${ext('.woff2').length} 個）。`);
must(ext('.woff').length === 0, '使わない形式（woff）の書体が入っています。');

const js = ext('.js').map((n) => readFileSync(join(DIST, n), 'utf8')).join('\n');
// ほかの版だけの物：サービスワーカー・ホーム画面への追加。
must(!/serviceWorker\.register|beforeinstallprompt/.test(js), 'ホーム画面に置く版だけの処理（サービスワーカーなど）が入っています。');
must(js.includes('kimetoku.netlify.app'), 'AI の口があるサーバーの場所が入っていません。');

const art = readdirSync(resolve(ROOT, '../prototype/src/ui/art')).filter((n) => n.endsWith('.webp')).length;
must(ext('.webp').length === art, `食べものの絵が ${ext('.webp').length} 枚です（元は ${art} 枚）。`);

if (problems.length > 0) {
  for (const p of problems) console.error(`check-dist: ${p}`);
  process.exit(1);
}
const mb = files.reduce((sum, f) => sum + statSync(f).size, 0) / 1024 / 1024;
console.log(`check-dist: 検査はすべて通りました（${files.length} 個、${mb.toFixed(1)} MB）。`);
