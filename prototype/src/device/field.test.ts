// @vitest-environment jsdom
// キーボードで画面が縮んだとき、書いている欄が隠れたままにならない。
import { followField } from './field';

/** その欄を、画面の上から top の所に置く（高さ40）。画面は、下から cover までが、ほかの物で隠れている。 */
function place(field: HTMLElement, top: number, screen: number, cover = 0): void {
  field.getBoundingClientRect = () => ({ left: 10, width: 200, top, bottom: top + 40 }) as DOMRect;
  document.elementFromPoint = (_x, y) => (y < 0 || y >= screen ? null : y >= screen - cover || y < top || y >= top + 40 ? document.body : field);
}

let stop: () => void;
const moved = vi.fn();
const field = (html: string): HTMLElement => {
  document.body.innerHTML = html;
  const at = document.body.firstElementChild as HTMLElement;
  at.scrollIntoView = moved;
  return at;
};
const shrink = () => window.dispatchEvent(new Event('resize'));

beforeEach(() => {
  moved.mockReset();
  stop = followField();
});
afterEach(() => stop());

test.each([
  ['画面の外に出た', 500, 400, 0],
  ['下の端が切れた', 370, 400, 0],
  ['ボタンの帯のうしろに入った', 320, 400, 60],
  ['上に出てしまった', -20, 400, 0],
])('%s欄を、画面の真ん中へ動かす', (_what, top, screen, cover) => {
  const at = field('<input type="text">');
  at.focus();
  place(at, top, screen, cover);
  shrink();
  expect(moved).toHaveBeenCalledExactlyOnceWith({ block: 'center' });
});

test('長い文を書く欄も、同じように動かす', () => {
  const at = field('<textarea></textarea>');
  at.focus();
  place(at, 500, 400);
  shrink();
  expect(moved).toHaveBeenCalledTimes(1);
});

test('見えているときは、動かさない', () => {
  const at = field('<input type="text">');
  at.focus();
  place(at, 200, 400, 60);
  shrink();
  expect(moved).not.toHaveBeenCalled();
});

test('書いていないとき（ボタンを押したあとなど）は、動かさない', () => {
  const at = field('<button>次へ</button>');
  at.focus();
  place(at, 500, 400);
  shrink();
  expect(moved).not.toHaveBeenCalled();
});

test('やめたあとは、動かさない', () => {
  const at = field('<input type="text">');
  at.focus();
  place(at, 500, 400);
  stop();
  shrink();
  expect(moved).not.toHaveBeenCalled();
});
