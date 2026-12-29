// スクロールする箱は、その中の absolute（.sr-only など）の位置の基準にもなっているか。
// 基準が箱の外にあると、箱を送っても付いていかず、外側の枠に見えない高さができる。読み上げやページ内検索がその文字を
// 見せようとしたときに、枠ごとずれて、画面が真っ白になる（jsdom では測れないので、決まりを CSS で確かめる）。
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('.', import.meta.url));

/** CSS の決まりを、1つずつ（セレクタ, 中身）にする。@media の中も同じに読む。 */
function rules(css: string): { selector: string; body: string }[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors, body]) =>
    selectors.split(',').map((s) => ({ selector: s.trim(), body })),
  );
}

it('スクロールする箱は、どれも位置の基準になっている', () => {
  const all = readdirSync(DIR)
    .filter((f) => f.endsWith('.css'))
    .flatMap((f) => rules(readFileSync(DIR + f, 'utf8')));
  const pick = (re: RegExp) => new Set(all.filter((r) => re.test(r.body)).map((r) => r.selector));
  const scrolls = pick(/overflow(-[xy])?\s*:[^;]*\b(auto|scroll)\b/);
  const placed = pick(/position\s*:\s*(relative|absolute|fixed|sticky)/);
  expect(scrolls.size).toBeGreaterThan(5);
  expect([...scrolls].filter((s) => !placed.has(s))).toEqual([]);
});
