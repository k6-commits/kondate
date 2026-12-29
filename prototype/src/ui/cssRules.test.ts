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
