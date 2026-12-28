// @vitest-environment jsdom
// キーボードで画面が縮んだとき、書いている欄が隠れたままにならない。
import { followField } from './field';

/** 大きさを見張る物。jsdom には、大きさも ResizeObserver もないので、まねる。 */
let watched: { box: Element; tell: () => void } | null = null;
class FakeResizeObserver {
  constructor(private tell: (entries: { target: Element }[]) => void) {}
  observe(box: Element) {
    watched = { box, tell: () => this.tell([{ target: box }]) };
  }
  disconnect() {
    watched = null;
  }
}

const moved = vi.fn();
let field: HTMLElement;
let height = 0;

/** 縦に送れる箱に、欄を1つ入れて、箱の高さを決める。 */
function show(html: string, overflow = 'auto'): void {
  document.body.innerHTML = `<div style="overflow-y: ${overflow}"><p>${html}</p></div>`;
  const box = document.body.firstElementChild!;
  Object.defineProperty(box, 'clientHeight', { get: () => height });
  field = box.querySelector('p')!.firstElementChild as HTMLElement;
  field.scrollIntoView = moved;
  height = 500;
}

/** 欄を、画面の上から top の所に置く（高さ40）。画面の下から cover までは、ほかの物で隠れている。 */
function place(top: number, screen: number, cover = 0): void {
  field.getBoundingClientRect = () => ({ left: 10, width: 200, top, bottom: top + 40 }) as DOMRect;
  document.elementFromPoint = (_x, y) => (y < 0 || y >= screen ? null : y >= screen - cover || y < top || y >= top + 40 ? document.body : field);
}

/** 箱の高さが変わる。 */
function resize(to: number): void {
  height = to;
  watched?.tell();
}

let stop: () => void;
beforeEach(() => {
  moved.mockReset();
  watched = null;
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  stop = followField();
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

test.each([
  ['画面の外に出た', 500, 400, 0],
  ['下の端が切れた', 370, 400, 0],
  ['ボタンの帯のうしろに入った', 320, 400, 60],
  ['上に出てしまった', -20, 400, 0],
])('%s欄を、画面の真ん中へ動かす', (_what, top, screen, cover) => {
  show('<input type="text">');
  field.focus();
  place(top, screen, cover);
  resize(240);
  expect(moved).toHaveBeenCalledExactlyOnceWith({ block: 'center' });
});

test('長い文を書く欄も、同じように動かす', () => {
  show('<textarea></textarea>');
  field.focus();
  place(500, 400);
  resize(240);
  expect(moved).toHaveBeenCalledTimes(1);
});

test('見えているときは、動かさない', () => {
  show('<input type="text">');
  field.focus();
  place(200, 400, 60);
  resize(240);
  expect(moved).not.toHaveBeenCalled();
});

test('書いていないとき（ボタンを押したあとなど）は、動かさない', () => {
  show('<button>次へ</button>');
  field.focus();
  place(500, 400);
  resize(240);
  expect(moved).not.toHaveBeenCalled();
});

test('大きさが変わったと知らされても、箱が縮むまでは、動かさない（iOS 17 は、先に知らせてくる）', () => {
  show('<input type="text">');
  field.focus();
  place(500, 400);
  window.dispatchEvent(new Event('resize'));
  expect(moved).not.toHaveBeenCalled();
  resize(240);
  expect(moved).toHaveBeenCalledTimes(1);
});

test('見張り始めの知らせだけでは、動かさない（本物の ResizeObserver は、見張り始めにも1回知らせる）', () => {
  show('<input type="text">');
  field.focus();
  place(500, 400);
  watched?.tell();
  expect(moved).not.toHaveBeenCalled();
});

test('自分で送って見えなくしたときと、箱が広がったときは、動かさない', () => {
  show('<input type="text">');
  field.focus();
  place(100, 400);
  resize(240);
  place(500, 400);
  resize(240);
  resize(500);
  expect(moved).not.toHaveBeenCalled();
});

test('送れる箱に入っていない欄（トークの書く所）は、見張らない', () => {
  show('<input type="text">', 'hidden');
  field.focus();
  expect(watched).toBeNull();
});

test('書き終えたあとと、やめたあとは、見張らない', () => {
  show('<input type="text">');
  field.focus();
  expect(watched?.box).toBe(document.body.firstElementChild);
  field.blur();
  expect(watched).toBeNull();
  field.focus();
  stop();
  expect(watched).toBeNull();
  field.blur();
  field.focus();
  expect(watched).toBeNull();
});
