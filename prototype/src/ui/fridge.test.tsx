// @vitest-environment jsdom
// 「いまある物で作る」の画面：家にある食材を選ぶ → 作れる料理を選ぶ → その日の夕食に決める。
// どの料理が作れるか・在庫と買い物リストの直し方は、エンジンの側（engine/fridge.test.ts）で確かめる。ここでは、札を押したとき・
// 書いて足したとき・日や買う物を替えたときに何が変わるか、決めたあとにどの画面へ移るか、選びかけがいつ残っていつ消えるか、言い方を確かめる。
import { act as reactAct, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { Action, AppState, FridgeFood, FridgeGroup, FridgeResult, ISODate, OnboardingInput } from '../engine';
import { advanceDay, applyAction, createInitialState, fridgeDishes, fridgeFoods, handleUserText } from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import { App } from './App';
import {
  addFoodText,
  buyOf,
  chosenFoods,
  countText,
  dayText,
  decidedText,
  dishOf,
  firstOf,
  foodNotes,
  groupNote,
  isFridgeEdits,
  levelOf,
  nextLevel,
  nowText,
  picksOf,
  withLevel,
} from './fridge';
import type { FridgeEdits } from './fridge';
import { startWithDrafts } from './drafts';
import { STORAGE_KEY, UI_STORAGE_KEY, checkAppState } from './storage';
import { useFridge } from './useFridge';

const MONDAY = '2026-11-09';
const TUE = '2026-11-10';
let now: ISODate = MONDAY;
const todayFn = () => now;
/** 混んだパソコンでも間に合うように、少し長く待つ。 */
const WAIT = { timeout: 4000 };

const demo = (input: OnboardingInput = DEMO_ONBOARDING, today: ISODate = MONDAY) => createInitialState(input, defaultCatalog, today);
const act = (s: AppState, a: Action) => applyAction(s, defaultCatalog, a).state;
const nameOf = (id: string) => defaultCatalog.ingredientById.get(id)?.name ?? id;
const idOf = (name: string) => defaultCatalog.ingredients.find((i) => i.name === name)!.id;
/** 月曜の買い物をぜんぶして、火曜になった家族（月曜の夕食は、作ったか聞いていない）。 */
function shopped(): AppState {
  let s = demo();
  for (const l of s.shopping.filter((x) => x.date <= s.today)) {
    for (const it of l.items) s = act(s, { type: 'check_item', shoppingDate: l.date, ingredientId: it.ingredientId, checked: true });
  }
  return advanceDay(s, defaultCatalog).state;
}

const saved = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as AppState;
const sheet = (id: string) => document.querySelector(`[data-sheet="${id}"]`) as HTMLElement;
const toast = () => document.querySelector('.toast-region')?.textContent ?? '';
const footer = () => document.querySelector('.os-by')?.textContent ?? '';
const reply = () => [...document.querySelectorAll('.fr-reply > p')].map((p) => p.textContent);

function open(s: AppState, { hash = '#fridge', target }: { hash?: string; target?: 'pwa' } = {}) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  if (target) window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ clock: 'calendar' }));
  window.location.hash = hash;
  now = s.today;
  return render(<App target={target} todayFn={todayFn} />);
}

const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const pickRadio = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));

/** 食材の札（名前がぴったり合う物）。 */
const tile = (name: string) => [...sheet('fridge').querySelectorAll<HTMLButtonElement>('.fr-tile')].find((b) => b.querySelector('.os-tile-name')?.textContent === name)!;
const level = (name: string) => tile(name).querySelector('.fr-level')?.textContent ?? null;
const shelf = () => document.querySelector('.fr-fridge-head')?.textContent ?? '';
const type = (text: string) => {
  fireEvent.change(screen.getByLabelText('食材を書いて足す'), { target: { value: text } });
  press('足す');
};
/** 仕様の例に近い7品（見本の家族は、卵を食べられない子がいる）。 */
const SEVEN = '牛乳、豆腐、キャベツ、にんじん、玉ねぎ、豚こま、しめじ';

const cards = (part?: string) => [...document.querySelectorAll<HTMLElement>(`${part ? `section[aria-labelledby="${part}"] ` : ''}.fr-dish`)];
const nameIn = (el: HTMLElement) => el.querySelector('.os-day-name')?.textContent ?? '';
const picked = () => cards().filter((c) => c.classList.contains('is-on'));
const choose = (el: HTMLElement) => fireEvent.click(el.querySelector('input') as HTMLInputElement);
const buyTiles = () => [...document.querySelectorAll<HTMLButtonElement>('.fr-buys .os-tile')];
const buyName = (b: HTMLElement) => b.querySelector('.os-tile-name')?.textContent;
const toDishes = () => {
  press('作れる料理を見る');
  expect(sheet('fridge-dishes')).toBeTruthy();
};

beforeEach(() => {
  now = MONDAY;
  window.localStorage.clear();
  window.location.hash = '';
});

afterEach(() => {
  delete (window as unknown as { claude?: unknown }).claude;
});

// ---------------------------------------------------------------------------
// 札の決まりと言い方（fridge.ts）
// ---------------------------------------------------------------------------

const food = (id: string, more: Partial<FridgeFood> = {}): FridgeFood => ({ id, name: nameOf(id), level: null, usedOn: [], dishes: 3, ...more });
const group = (key: FridgeGroup['key'], ...foods: FridgeFood[]): FridgeGroup => ({ key, label: key, foods });

describe('札の答え', () => {
  const bought = food('cabbage', { level: 'plenty', record: { acquiredOn: MONDAY, frozen: false, old: false } });
  const plain = food('onion');
  const gone = food('miso', { ranOut: true });
  const groups = [group('stock', bought, gone), group('veg', plain, food('carrot'))];

  it('押すたびに、ある → 少し → なし。切れたと聞いた調味料は、ある・なしだけ', () => {
    expect([nextLevel(plain, 'none'), nextLevel(plain, 'plenty'), nextLevel(plain, 'some')]).toEqual(['plenty', 'some', 'none']);
    expect([nextLevel(gone, 'none'), nextLevel(gone, 'plenty')]).toEqual(['plenty', 'none']);
  });

  it('はじめの答えに戻したら、変えていないことにする', () => {
    let edits: FridgeEdits = {};
    expect(levelOf(bought, edits)).toBe('plenty');
    edits = withLevel(edits, bought, 'some');
    expect(edits).toEqual({ cabbage: 'some' });
    edits = withLevel(edits, bought, 'none');
    expect(edits).toEqual({ cabbage: 'none' });
    expect(withLevel(edits, bought, 'plenty')).toEqual({});
    expect(withLevel(withLevel({}, plain, 'plenty'), plain, 'none')).toEqual({});
  });

  it('エンジンには、選んだ物と、外した物（もうない）だけを伝える。選んでいない物は、何も言わない', () => {
    expect(picksOf(groups, {})).toEqual([{ ingredientId: 'cabbage', level: 'plenty' }]);
    expect(picksOf(groups, { cabbage: 'none', onion: 'some' })).toEqual([
      { ingredientId: 'cabbage', level: 'none' },
      { ingredientId: 'onion', level: 'some' },
    ]);
  });

  it('棚には、いま選んだ物から並べる', () => {
    expect(chosenFoods(groups, { carrot: 'plenty', onion: 'some' }).map((x) => [x.food.id, x.level])).toEqual([
      ['onion', 'some'],
      ['carrot', 'plenty'],
      ['cabbage', 'plenty'],
    ]);
    expect(chosenFoods(groups, { cabbage: 'none' })).toEqual([]);
  });

  it('形の違う書きかけは使わない', () => {
    expect(isFridgeEdits({ onion: 'some', cabbage: 'none' })).toBe(true);
    for (const v of [null, [], { onion: 'たっぷり' }, { onion: 1 }, 'onion']) expect(isFridgeEdits(v), JSON.stringify(v)).toBe(false);
  });
});

describe('言い方', () => {
  it('札の下の文：買った日・冷凍・切れた・ほかの日に使う', () => {
    const at = (acquiredOn: ISODate, more = {}) => ({ record: { acquiredOn, frozen: false, old: false, ...more } });
    const s = { today: '2026-11-12' };
    expect(foodNotes(s, food('onion'))).toEqual([]);
    expect(foodNotes(s, food('onion', at('2026-11-11')))).toEqual([]);
    expect(foodNotes(s, food('onion', at('2026-11-09')))).toEqual([{ text: '3日前に買った' }]);
    expect(foodNotes(s, food('tofu_silken', at('2026-11-05', { old: true })))).toEqual([{ text: '7日前に買った', old: true }]);
    expect(foodNotes(s, food('chicken_thigh', at('2026-11-05', { frozen: true })))).toEqual([{ text: '冷凍' }]);
    expect(foodNotes(s, food('miso', { ranOut: true }))).toEqual([{ text: '切れた' }]);
    expect(foodNotes(s, food('onion', { usedOn: ['2026-11-13', '2026-11-16', '2026-11-17'] }))).toEqual([{ text: '明日・月曜に使う' }]);
    expect(groupNote(group('veg'))).toBeNull();
    expect(groupNote(group('stock', food('onion', at('2026-11-11'))))).toBe('まだありますか？ ない物は、押して外してください。');
    expect(groupNote(group('stock', food('onion', at('2026-11-01', { old: true }))))).toContain('傷んでいないか見てから');
  });

  it('日と数：今日・明日・曜日、作れる料理の数、決めたあとの知らせ', () => {
    expect([dayText(MONDAY, MONDAY), dayText(MONDAY, TUE), dayText(MONDAY, '2026-11-13')]).toEqual(['今日', '明日', '金曜']);
    const some = [{}, {}] as unknown as FridgeResult['ready'];
    expect(countText({ ready: some, oneMore: [] })).toBe('いまある物だけで 2品・あと1品買えば 0品');
    expect(countText({ ready: [], oneMore: [] })).toBe('もう少し選ぶと、作れる料理が出ます。');
    expect(decidedText(MONDAY, TUE, { name: '肉じゃが', buy: null })).toBe('明日の夕食を「肉じゃが」にしました。');
    expect(decidedText(MONDAY, MONDAY, { name: '肉じゃが', buy: { ingredientId: 'potato', name: 'じゃがいも', quantity: '1袋', yen: 330 } })).toBe(
      '今日の夕食を「肉じゃが」にしました。じゃがいもは、買い物リストに入れました。',
    );
    const s = demo();
    const main = defaultCatalog.dishById.get(s.meals[0].dishIds[0])!.name;
    expect(nowText(s, defaultCatalog, MONDAY)).toBe(`11/9(月)の献立は、いま「${main}」です。決めると、入れ替わります。`);
    expect(nowText(s, defaultCatalog, '2026-11-14')).toBe('11/14(土)の献立は、まだありません。');
  });

  it('はじめの数だけ出し、選んでいる物は後ろにあっても出す', () => {
    const list = ['a', 'b', 'c', 'd', 'e'];
    expect(firstOf(list, 2, false, () => false)).toEqual(['a', 'b']);
    expect(firstOf(list, 2, false, (x) => x === 'd')).toEqual(['a', 'b', 'd']);
    expect(firstOf(list, 2, true, () => false)).toEqual(list);
  });

  it('書いて足した返事：足した物・外した物・いつもある物・食べられない物・料理の名前・知らない物', () => {
    const s = shopped();
    const groups = fridgeFoods(s, defaultCatalog, s.today);
    const child = s.household.members.find((m) => m.exclusions.length > 0)!.nickname;
    const add = (text: string, edits: FridgeEdits = {}) => addFoodText(s, defaultCatalog, s.today, groups, edits, text);
    const r = add('キャベツ、にんじん少し、醤油、卵、ぶり大根、グァバ');
    expect(r.reply).toEqual([
      'キャベツ、にんじん（少し）を足しました。',
      '醤油は、いつも家にあるものとして数えています。',
      `卵は、${child}が食べられないので選べません。`,
      '「ぶり大根」は料理の名前なので、食材として数えられません。',
      '「グァバ」は見つかりませんでした。別の呼び方で書いてみてください。',
    ]);
    expect(r.edits).toEqual({ cabbage: 'plenty', carrot: 'some' });
    expect(add('キャベツはもうない', r.edits)).toMatchObject({ edits: { carrot: 'some' }, reply: ['キャベツを外しました。'] });
    // 札にない食材は、わけを答える：使う夕食がまだない・銘柄によっては食べられない・料理はあるがいまは出せない（同じわけは、まとめる）
    expect(add('みょうが、オクラ').reply).toEqual(['みょうが、オクラを使う夕食は、まだありません。']);
    expect(add('ベーコン、ウインナー').reply).toEqual([`ベーコン、ウインナーは、${child}の食べられない物が入っている銘柄があるので選べません。`]);
    expect(add('さんま、牛乳、アボカド').reply).toEqual([
      'さんまを使う夕食は、季節が違うので、いまは出せません。',
      '牛乳を使う夕食は、家族の食べられない物が入るか、選んだ国や好みに合わないので、いまは出せません。',
      'アボカドを使う夕食は、選んだ国や好みに合わないので、いまは出せません。',
    ]);
    expect(add('こんにちは').edits).toEqual({});
    expect(add('、').reply).toEqual(['食材の名前が見つかりませんでした。「キャベツ、豚こま」のように書いてください。']);
  });
});

describe('選んでいる料理と買う物', () => {
  const s = shopped();
  const result = fridgeDishes(s, defaultCatalog, s.today, picksOf(fridgeFoods(s, defaultCatalog, s.today), {}));

  it('何も選んでいなければ、いちばん上の料理と、いちばん料理が増える物', () => {
    expect(result.ready.length).toBeGreaterThan(0);
    const buy = buyOf(result, null, null);
    expect(buy).toBe(result.buys[0]);
    expect(dishOf(result, null, buy)).toBe(result.ready[0]);
    const none = { ...result, ready: [] };
    expect(dishOf(none, null, result.buys[1])!.dishId).toBe(result.buys[1].dishIds[0]);
    expect(dishOf({ ready: [], oneMore: [], buys: [], tooOld: [] }, 'x', null)).toBeNull();
  });

  it('買う物のある料理を選んでいれば、その買う物を開いておく（選んだ札を、画面から消さない）', () => {
    const other = result.buys[2];
    expect(buyOf(result, null, other.dishIds[0])).toBe(other);
    expect(buyOf(result, result.buys[1].ingredientId, result.ready[0].dishId)).toBe(result.buys[1]);
    // もうない物・料理を覚えていたら、はじめに戻す
    expect(buyOf(result, 'no_such_food', 'no_such_dish')).toBe(result.buys[0]);
    expect(dishOf(result, 'no_such_dish', null)).toBe(result.ready[0]);
  });
});

// ---------------------------------------------------------------------------
// 画面
// ---------------------------------------------------------------------------

describe('家にある食材を選ぶ', () => {
  it('前の買い物の物は、はじめから選んである。押すと、ある → 少し → なし と変わり、棚と作れる料理の数も変わる', async () => {
    const s = shopped();
    open(s);
    const stock = fridgeFoods(s, defaultCatalog, s.today)[0].foods;
    const first = stock.filter((f) => f.level);
    expect(shelf()).toContain(`${first.length}品`);
    expect(first.map((f) => level(f.name))).toEqual(first.map((f) => (f.level === 'some' ? '少し' : 'ある')));
    expect(footer()).toMatch(/^いまある物だけで \d+品・あと1品買えば \d+品$/);
    const before = footer();

    expect(tile('キャベツ').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(tile('キャベツ'));
    expect([level('キャベツ'), tile('キャベツ').getAttribute('aria-pressed')]).toEqual(['ある', 'true']);
    expect(shelf()).toContain(`${first.length + 1}品：キャベツ`);
    await waitFor(() => expect(footer()).not.toBe(before), WAIT);
    fireEvent.click(tile('キャベツ'));
    expect([level('キャベツ'), tile('キャベツ').getAttribute('aria-pressed')]).toEqual(['少し', 'mixed']);
    fireEvent.click(tile('キャベツ'));
    expect(level('キャベツ')).toBeNull();
    await waitFor(() => expect(footer()).toBe(before), WAIT);
    // 見るだけでは、献立も在庫も変えない
    expect(saved().inventory).toEqual(s.inventory);
  });

  it('食べられない家族がいる食材と、調味料は、札に出さない', () => {
    open(shopped());
    expect(tile('卵')).toBeUndefined();
    expect(tile('醤油')).toBeUndefined();
    expect(tile('キャベツ')).toBeTruthy();
  });

  it('書いて足す：返事が出て、札が変わり、欄は空になる。空のままでは押せない', () => {
    open(shopped());
    expect(button('足す').disabled).toBe(true);
    type('キャベツ、しめじ少し');
    expect(reply()).toEqual(['キャベツ、しめじ（少し）を足しました。']);
    expect([level('キャベツ'), level('しめじ')]).toEqual(['ある', '少し']);
    expect((screen.getByLabelText('食材を書いて足す') as HTMLInputElement).value).toBe('');
    // 変換を決める Enter では足さず、そのあとの Enter で足す
    const input = screen.getByLabelText('食材を書いて足す');
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '白菜' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(level('白菜')).toBeNull();
    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(level('白菜')).toBe('ある');
  });

  it('何も買っていない家族：棚は空っぽ。それでも、あと1品で作れる料理を見られる', () => {
    open(demo());
    expect(shelf()).toContain('0品');
    expect(screen.getByText('まだ空っぽです。下から選んでください。')).toBeTruthy();
    expect(footer()).toMatch(/^いまある物だけで 0品・あと1品買えば [1-9]\d*品$/);
    toDishes();
    expect(cards('fridge-ready')).toEqual([]);
    expect(sheet('fridge-dishes').textContent).toContain('まだ見つかりません。下の「あと1品買えば」から選ぶか');
    expect(picked().length).toBe(1);
  });

  it('組の目次を押すと、その見出しに移る', () => {
    open(shopped());
    press('野菜');
    expect(document.activeElement?.id).toBe('fridge-veg');
  });
});

describe('作れる料理から選んで、決める', () => {
  it('いまある物だけで作れる料理：決めると、その日の献立と在庫が変わり、買い物は増えない。今週の献立でその日を見せる', () => {
    const s = shopped();
    open(s);
    type(SEVEN);
    toDishes();
    const ready = cards('fridge-ready');
    expect(ready.length).toBe(4);
    const more = document.querySelector('section[aria-labelledby="fridge-ready"] > .text-btn') as HTMLButtonElement;
    expect(more.textContent).toMatch(/^ほかの料理も見る（あと\d+品）$/);
    fireEvent.click(more);
    expect(cards('fridge-ready').length).toBeGreaterThan(4);
    const card = cards('fridge-ready').find((c) => nameIn(c) === '豚の生姜焼き')!;
    choose(card);
    expect(picked().map(nameIn)).toEqual(['豚の生姜焼き']);
    // 選んだ札には、使う量と、替えた材料まで出す
    expect(card.textContent).toMatch(/豚こま切れ肉\d+g/);
    expect(card.textContent).toContain('のかわりに、豚こま切れ肉を使います。');
    expect(footer()).toBe('「豚の生姜焼き」・いまある物だけで作れます');
    press('今日の夕食にする');

    const meal = saved().meals.find((m) => m.date === s.today)!;
    expect(defaultCatalog.dishById.get(meal.dishIds[0])!.name).toBe('豚の生姜焼き');
    expect(meal.changedBy).toBe('user');
    expect(saved().inventory.find((i) => i.ingredientId === idOf('豚こま切れ肉'))).toMatchObject({ level: 'plenty' });
    expect(sheet('week')).toBeTruthy();
    expect(toast()).toBe('今日の夕食を「豚の生姜焼き」にしました。');
    // 献立の札にも、替えた材料を書く
    expect(sheet('week').textContent).toMatch(/材料.+のかわりに、豚こま切れ肉を使います。/);
    expect(saved().chat.some((m) => m.from === 'user' && m.text === 'いまある物で「豚の生姜焼き」にする')).toBe(true);
  });

  it('あと1品：買う物を押すと、その物で作れる料理に替わる。決めると、買い物リストに入る', () => {
    const s = shopped();
    open(s);
    type(SEVEN);
    toDishes();
    const tiles = buyTiles();
    expect(tiles.length).toBe(8);
    expect(tiles[0].getAttribute('aria-pressed')).toBe('true');
    expect(tiles[0].textContent).toMatch(/\d+品作れる約[\d,]+円$/);
    const name = buyName(tiles[1])!;
    fireEvent.click(tiles[1]);
    expect(buyTiles().map((b) => b.getAttribute('aria-pressed'))[1]).toBe('true');
    expect(screen.getByRole('heading', { name: `${name}を買うと作れる料理` })).toBeTruthy();
    // いまある物だけの料理を選んでいるあいだは、そのまま。買う物の料理を押したら、そちらに移る
    expect(picked()[0].closest('section')!.getAttribute('aria-labelledby')).toBe('fridge-ready');
    const card = cards('fridge-more')[0];
    expect(card.textContent).toContain(`買う：${name}`);
    choose(card);
    expect(picked().length).toBe(1);
    expect(footer()).toBe(`「${nameIn(card)}」・買う物は${name}だけ`);
    // 選んだ料理が要らない物を押したら、その物の、はじめの料理に移る
    fireEvent.click(buyTiles()[2]);
    expect(footer()).toBe(`「${nameIn(cards('fridge-more')[0])}」・買う物は${buyName(buyTiles()[2])}だけ`);
    const [buy, dish] = [buyName(buyTiles()[2])!, nameIn(picked()[0])];
    press('今日の夕食にする');
    expect(toast()).toBe(`今日の夕食を「${dish}」にしました。${buy}は、買い物リストに入れました。`);
    const id = idOf(buy);
    expect(saved().shopping.some((l) => l.items.some((i) => i.ingredientId === id && !i.checked && i.forDates.includes(s.today)))).toBe(true);
  });

  it('日を替えると、その日の夕食として決まる。もとの日の献立は変わらない', () => {
    const s = shopped();
    open(s);
    type(SEVEN);
    toDishes();
    expect((screen.getByRole('radio', { name: '今日' }) as HTMLInputElement).checked).toBe(true);
    pickRadio('明日');
    expect(sheet('fridge-dishes').textContent).toContain('11/11(水)の献立は、いま「');
    const name = nameIn(picked()[0]);
    press('明日の夕食にする');
    const dishOn = (date: ISODate) => defaultCatalog.dishById.get(saved().meals.find((m) => m.date === date)!.dishIds[0])!.name;
    expect(dishOn('2026-11-11')).toBe(name);
    expect(saved().meals.find((m) => m.date === s.today)).toEqual(s.meals.find((m) => m.date === s.today));
    expect(toast()).toContain(`明日の夕食を「${name}」にしました。`);
  });

  it('［変える］で食材に戻って足すと、料理が増える。選んだ料理は、作れるあいだ残る', () => {
    open(shopped());
    toDishes();
    const second = cards('fridge-ready')[1];
    const name = nameIn(second);
    choose(second);
    press('いまある物を変える');
    expect(sheet('fridge')).toBeTruthy();
    fireEvent.click(tile('キャベツ'));
    toDishes();
    expect(picked().map(nameIn)).toEqual([name]);
    // 戻るは、食材 → 開いた画面の順
    press('戻る');
    expect(sheet('fridge')).toBeTruthy();
    expect(level('キャベツ')).toBe('ある');
  });

  it('決めたあとに開くと、はじめから選び直し（決めた物は、もう在庫に入っている）', () => {
    open(shopped());
    type(SEVEN);
    toDishes();
    press('今日の夕食にする');
    fireEvent.click(button(/^いまある物で作る/));
    expect(level('しめじ')).toBe('ある');
    expect(reply()).toEqual([]);
    expect(sheet('fridge').querySelector('.fr-group')?.textContent).toBe('前の買い物から');
    expect([...sheet('fridge').querySelectorAll('section[aria-labelledby="fridge-stock"] .os-tile-name')].map((x) => x.textContent)).toContain('しめじ');
  });

  it('その日までもたない物は、数えていないと知らせる', () => {
    open(shopped());
    type('もやし');
    toDishes();
    pickRadio('金曜');
    expect(document.querySelector('.os-notice')?.textContent).toMatch(/もやし.*は、金曜までもたないので、数えていません。/);
  });
});

describe('決めたあと', () => {
  /** 豚こま切れ肉で作る生姜焼きに決めた家族。 */
  const decided = () => {
    open(shopped());
    type(SEVEN);
    toDishes();
    fireEvent.click(document.querySelector('section[aria-labelledby="fridge-ready"] > .text-btn') as HTMLButtonElement);
    choose(cards('fridge-ready').find((c) => nameIn(c) === '豚の生姜焼き')!);
    press('今日の夕食にする');
  };

  it('料理モードの材料のページにも、替えた材料を書く。手順の中の名前と違っても、迷わないように', () => {
    decided();
    const day = document.getElementById(`day-${TUE}`)!;
    fireEvent.click([...day.querySelectorAll('button')].find((b) => b.textContent === '作り方を見る')!);
    const page = document.querySelector('.cook') as HTMLElement;
    expect(page.querySelector('#cook-title')?.textContent).toBe('豚の生姜焼き');
    expect(page.querySelector('.cook-swap')?.textContent).toMatch(/のかわりに、豚こま切れ肉を使います。/);
    // 材料の表にも、替えたあとの名前と量が出る
    expect([...page.querySelectorAll('.amounts-name')].map((x) => x.textContent)).toContain('豚こま切れ肉');
  });

  it('替えた材料は、保存と書き出しでも残り、形が違うデータは読み込まない', () => {
    decided();
    const s = saved();
    const meal = s.meals.find((m) => m.date === TUE)!;
    expect(meal.swaps!.length).toBeGreaterThan(0);
    expect(checkAppState(s)).toBeNull();
    for (const swaps of [{}, [{ dishId: 'x' }], [{ dishId: 'x', from: 'y', to: { ingredientId: 'z' } }], ['x']]) {
      const bad = { ...s, meals: s.meals.map((m) => (m.date === TUE ? { ...m, swaps } : m)) };
      expect(checkAppState(bad), JSON.stringify(swaps)).toBe('献立（meals）の替えた材料のデータが正しくありません');
    }
  });

  it('献立のない土曜でも、今日の夕食を作れる。今週の献立に土曜の札が増え、今日の帯にも出る', () => {
    let s = demo();
    while (s.today < '2026-11-14') s = advanceDay(s, defaultCatalog).state;
    expect(s.meals.some((m) => m.date === s.today)).toBe(false);
    open(s);
    expect(sheet('fridge').textContent).toContain('今日の夕食に作れる料理が出ます');
    type(SEVEN);
    toDishes();
    expect(sheet('fridge-dishes').textContent).toContain('11/14(土)の献立は、まだありません。');
    const name = nameIn(picked()[0]);
    press('今日の夕食にする');
    expect(document.getElementById('day-2026-11-14')!.textContent).toContain(name);
    expect(document.querySelector('.today-strip')?.textContent).toContain(name);
    expect(toast()).toBe(`今日の夕食を「${name}」にしました。`);
  });

  it('選んでいるあいだに家族が変わって、その料理を出せなくなっていたら、決めずに、選び直してもらう', () => {
    const s = shopped();
    open(s);
    type(SEVEN);
    toDishes();
    fireEvent.click(document.querySelector('section[aria-labelledby="fridge-ready"] > .text-btn') as HTMLButtonElement);
    choose(cards('fridge-ready').find((c) => nameIn(c) === '豚の生姜焼き')!);
    // 別のタブで、家族の1人が豚肉を食べられなくなった。保存が変わると、開いている画面も、その記録に替わる
    const pork = { ...s, household: { ...s.household, members: s.household.members.map((m, i) => (i === 0 ? { ...m, exclusions: [{ type: 'allergen' as const, id: 'pork' as const }] } : m)) } };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pork));
    reactAct(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: JSON.stringify(pork) }));
    });
    expect(cards().map(nameIn)).not.toContain('豚の生姜焼き');
    expect(picked().length).toBeLessThanOrEqual(1);
  });

  it('画面が替わるより先に押しても、出せない料理には決めない。わけを言って、選び直してもらう', () => {
    const s = shopped();
    open(s);
    type(SEVEN);
    toDishes();
    fireEvent.click(document.querySelector('section[aria-labelledby="fridge-ready"] > .text-btn') as HTMLButtonElement);
    choose(cards('fridge-ready').find((c) => nameIn(c) === '豚の生姜焼き')!);
    const pork = { ...s, household: { ...s.household, members: s.household.members.map((m, i) => (i === 0 ? { ...m, exclusions: [{ type: 'allergen' as const, id: 'pork' as const }] } : m)) } };
    const go = button('今日の夕食にする');
    reactAct(() => {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pork));
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
      go.click();
    });
    expect(toast()).toBe('家族や献立が変わったので、決められませんでした。もう一度選んでください。');
    expect(saved().meals).toEqual(s.meals);
    expect(saved().inventory).toEqual(s.inventory);
    expect(sheet('fridge-dishes')).toBeTruthy();
    expect(cards().map(nameIn)).not.toContain('豚の生姜焼き');
  });
});

describe('入口と、選びかけ', () => {
  it('今週の献立の行と、日ごとの［差し替え］から開く。［差し替え］からは、その日の夕食を選ぶ', () => {
    const s = shopped();
    open(s, { hash: '#week' });
    fireEvent.click(button(/^いまある物で作る/));
    expect(sheet('fridge').textContent).toContain('今日の夕食に作れる料理が出ます');
    press('戻る');
    expect(sheet('week')).toBeTruthy();
    const day = document.getElementById('day-2026-11-12')!;
    fireEvent.click([...day.querySelectorAll('button')].find((b) => b.textContent === '差し替え')!);
    fireEvent.click([...day.querySelectorAll('button')].find((b) => b.textContent === 'いまある物から選ぶ')!);
    expect(sheet('fridge').textContent).toContain('木曜の夕食に作れる料理が出ます');
    toDishes();
    expect((screen.getByRole('radio', { name: '木曜' }) as HTMLInputElement).checked).toBe(true);
    expect(button('木曜の夕食にする')).toBeTruthy();
  });

  it('決められる日がなければ、わけを言う', () => {
    // 今日の夕食は作った。ほかの日の献立は、まだない
    const s = act(demo(), { type: 'cooked', date: MONDAY });
    open({ ...s, meals: s.meals.filter((m) => m.date === MONDAY) });
    expect(sheet('fridge').textContent).toContain('いま決められる夕食がありません。');
    expect(document.querySelector('.fr-fridge')).toBeNull();
    // 作れる料理の画面を直接開いても、同じ
    window.location.hash = '#fridge-dishes';
    return waitFor(() => expect(sheet('fridge-dishes').textContent).toContain('いま決められる夕食がありません。'), WAIT);
  });

  it('アプリの版が新しくなっても、選びかけは残る。日が変わっていたら使わない', () => {
    const s = shopped();
    const start = (draft: unknown) => {
      (window as unknown as { claude: unknown }).claude = { hot: { data: { v: 1, drafts: { fridge: draft } } } };
      startWithDrafts(() => {});
    };
    start({ today: s.today, edits: { cabbage: 'some' } });
    const first = open(s);
    expect(level('キャベツ')).toBe('少し');
    first.unmount();
    start({ today: MONDAY, edits: { cabbage: 'some' } });
    const second = open(s);
    expect(level('キャベツ')).toBeNull();
    second.unmount();
    start({ today: s.today, edits: { cabbage: 'たっぷり' } });
    open(s);
    expect(level('キャベツ')).toBeNull();
  });

  it('日が変わったときと、家族ごと入れ替わったときは、選びかけを捨てる。ほかの変化では残す', () => {
    const s = shopped();
    const [foods] = fridgeFoods(s, defaultCatalog, s.today);
    const epochRef = { current: 0 };
    const hook = renderHook((p: { state: AppState }) => useFridge({ state: p.state, epochRef }), { initialProps: { state: s } });
    const edit = () => reactAct(() => hook.result.current.setLevel(foods.foods[0], 'none'));
    edit();
    expect(Object.keys(hook.result.current.edits)).toEqual([foods.foods[0].id]);
    hook.rerender({ state: handleUserText(s, defaultCatalog, '明日はパパいらない').state });
    expect(Object.keys(hook.result.current.edits)).toEqual([foods.foods[0].id]);
    hook.rerender({ state: advanceDay(s, defaultCatalog).state });
    expect(hook.result.current.edits).toEqual({});
    edit();
    epochRef.current += 1;
    hook.rerender({ state: { ...s } });
    expect(hook.result.current.edits).toEqual({});
  });
});
