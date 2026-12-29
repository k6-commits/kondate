// @vitest-environment jsdom
// 窓の題の帯：つかむと窓が動く。帯の中のボタンや、帯の外では動かない。画面を拡大しても、帯の高さは変わらない。
import { fakeBridge, removeFakeBridge } from './bridge.fake';
import { holdBar, setLook, tellComposing } from './window';

let fake: ReturnType<typeof fakeBridge>;
beforeAll(() => {
  holdBar();
  tellComposing();
});
beforeEach(() => {
  fake = fakeBridge();
});
afterEach(() => {
  removeFakeBridge();
  document.body.replaceChildren();
  setLook({ zoom: 1, full: false });
});

function press(el: Element, clientY: number, over: MouseEventInit = {}): boolean {
  return el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientY, detail: 1, button: 0, ...over }));
}

test('帯をつかむと、窓を動かしてもらう。続けて2回なら、そのことも伝える', () => {
  // false：文字を選び始めない（preventDefault）。
  expect(press(document.body, 20)).toBe(false);
  expect(press(document.body, 20, { detail: 2 })).toBe(false);
  expect(fake.named('grab').map((c) => c.twice)).toEqual([false, true]);
});

test('帯の下・右のボタン・帯の中の押せる物では、窓は動かない', () => {
  const button = document.createElement('button');
  const icon = document.createElement('span');
  button.append(icon);
  document.body.append(button);
  expect(press(document.body, 52)).toBe(true);
  expect(press(document.body, 20, { button: 2 })).toBe(true);
  expect(press(icon, 20)).toBe(true);
  expect(fake.calls).toEqual([]);
});

test('拡大しているときは、帯は画面の数え方では低くなる。フルスクリーンの印も付ける', () => {
  setLook({ zoom: 1.25, full: true });
  const root = document.documentElement;
  expect(root.style.getPropertyValue('--zoom')).toBe('1.25');
  expect(root.hasAttribute('data-full')).toBe(true);
  expect(press(document.body, 41)).toBe(false);
  expect(press(document.body, 42)).toBe(true);
  setLook({ zoom: 'x', full: 'x' });
  expect(root.style.getPropertyValue('--zoom')).toBe('1.25');
  expect(root.hasAttribute('data-full')).toBe(false);
});

test('書きかけの文字があるあいだを、窓のほうに伝える', () => {
  const field = document.body.appendChild(document.createElement('textarea'));
  for (const name of ['compositionstart', 'compositionupdate', 'compositionend']) field.dispatchEvent(new CompositionEvent(name, { bubbles: true }));
  expect(fake.calls).toEqual([
    { call: 'composing', on: true },
    { call: 'composing', on: false },
  ]);
});
