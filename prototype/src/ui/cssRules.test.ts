// 書いてしまうと画面がくずれる CSS の組み合わせが、入り込んでいないか（jsdom では測れないので、書き方で確かめる）。
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('.', import.meta.url));

/** CSS の決まりを、1つずつ（セレクタ, 中身）にする。@media の中も同じに読む。 */
function rules(css: string): { selector: string; body: string }[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors, body]) =>
    selectors.split(',').map((s) => ({ selector: s.trim(), body })),
  );
}

const all = readdirSync(DIR)
  .filter((f) => f.endsWith('.css'))
  .flatMap((f) => rules(readFileSync(DIR + f, 'utf8')));

// 中の absolute（.sr-only など）の位置の基準が箱の外にあると、箱を送っても付いていかず、外側の枠に見えない高さができる。
// 読み上げやページ内検索がその文字を見せようとしたときに、枠ごとずれて、画面が真っ白になる。
it('スクロールする箱は、どれも位置の基準になっている', () => {
  const pick = (re: RegExp) => new Set(all.filter((r) => re.test(r.body)).map((r) => r.selector));
  const scrolls = pick(/overflow(-[xy])?\s*:[^;]*\b(auto|scroll)\b/);
  const placed = pick(/position\s*:\s*(relative|absolute|fixed|sticky)/);
  expect(scrolls.size).toBeGreaterThan(5);
  expect([...scrolls].filter((s) => !placed.has(s))).toEqual([]);
});

// 開いたまま文字を大きくすると（Mac の ⌘+）、WebKit は、文字の幅で決まる列に前の幅を使い続けて、となりの字と重ねてしまう。flex なら起きない。
it('文字の幅で決まる列と、baseline のそろえを、1つの grid で使わない', () => {
  const grids = all.filter((r) => /grid-template-columns\s*:[^;]*\b(auto|min-content|max-content|fit-content)\b/.test(r.body));
  expect(grids.length).toBeGreaterThan(5);
  expect(grids.filter((r) => /\bbaseline\b/.test(r.body)).map((r) => r.selector)).toEqual([]);
});

// 食べる時間の時計は、本文の見えている高さ（100cqh）から大きさを決める。箱の印（container-type: size）が外れると、cqh は画面の高さになって、
// 小さいスマホや、タイマーの札が出ているときに、輪が下の段に隠れる。
it('食べる時間の時計は、本文の見えている高さに合わせて小さくなる', () => {
  const body = (selector: string) => all.filter((r) => r.selector === selector).map((r) => r.body).join(';');
  expect(body('.dial')).toMatch(/width\s*:[^;]*\b100cqh\b/);
  const box = body('.sheet[data-sheet="person-set"] .sheet-body');
  expect(box).toMatch(/container-type\s*:\s*size\b/);
  // iOS 16 の cqh は、箱の上下の余白まで高さに数える。箱には余白を付けない（下の余白は ::after）。
  expect(box).toMatch(/padding-block\s*:\s*0\s*(;|$)/);
  expect(box).not.toMatch(/padding(-top|-bottom)?\s*:/);
  // 版や画面ごとの、別の大きさは決めない。
  expect(all.filter((r) => /(^|\s)\.dial$/.test(r.selector) && /\bwidth\s*:/.test(r.body)).map((r) => r.selector)).toEqual(['.dial']);
});

// 横にしたスマホは低いので、体に合わせる設定の札を上に貼りつけたままにすると、選ぶ所が数 px しか見えず、押せない。
it('低い画面では、体に合わせる設定の札を、中身といっしょに送る', () => {
  const css = readFileSync(DIR + 'personal.css', 'utf8');
  const low = [...css.matchAll(/@media\s*\(max-height:\s*480px\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].flatMap(([, block]) => rules(block));
  expect(low.filter((r) => r.selector === '.set-tabs').map((r) => r.body.trim())).toEqual(['position: static;']);
});
