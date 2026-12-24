// @vitest-environment jsdom
// 「今週のおすすめ」の画面：希望を選ぶ → 3枚のカード → 1週間の中身 → 決める。
// 料理の選び方・予算とアレルギーの確かめは、エンジンの側（engine/osusume*.test.ts）で確かめる。ここでは、押したときに何が変わって
// どの画面に移るか、作った案がいつ残っていつ消えるか、AI に何回・何を頼むか、言い方を確かめる。
import { act as reactAct, createEvent, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { Action, AppState, ISODate, OnboardingInput, OsusumePlan, OsusumeTheme, OsusumeWish } from '../engine';
import {
  applyAction,
  createInitialState,
  defaultOsusumeWish,
  findDish,
  osusumeAiRequest,
  osusumeMemory,
  osusumePlans,
  weekCost,
} from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import { AiReader, SUGGEST_TIMEOUT_MS } from './ai';
import { App } from './App';
import {
  askExamples,
  askMissText,
  changedDays,
  cheapestMiss,
  costNote,
  daysText,
  isWishEdit,
  leadText,
  mdText,
  mergeWish,
  minutesText,
  planMissText,
  safetyText,
  sameWish,
  sourceText,
  staleText,
  tidyWish,
  wishChips,
  wishDays,
  yenDiffText,
} from './osusume';
import { shortDishName } from './world';
import { STORAGE_KEY, UI_STORAGE_KEY } from './storage';
import { useOsusume } from './useOsusume';

const MONDAY = '2026-11-09';
let now: ISODate = MONDAY;
const todayFn = () => now;
/** 混んだパソコンでも間に合うように、少し長く待つ。 */
const WAIT = { timeout: 4000 };

const demo = (input: OnboardingInput = DEMO_ONBOARDING, today: ISODate = MONDAY) => createInitialState(input, defaultCatalog, today);
const act = (s: AppState, a: Action) => applyAction(s, defaultCatalog, a).state;
const nameOf = (id: string) => defaultCatalog.dishById.get(id)?.name ?? id;
/** 画面と同じ計算の、はじめの3案。 */
const plansFor = (s: AppState, more: Partial<OsusumeWish> = {}) => osusumePlans(s, defaultCatalog, { ...defaultOsusumeWish(s), ...more }, { turn: 0, avoid: [] });

const saved = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as AppState;
const sheet = (id: string) => document.querySelector(`[data-sheet="${id}"]`) as HTMLElement;
const toast = () => document.querySelector('.toast-region')?.textContent ?? '';
const notice = () => document.querySelector('.os-notice')?.textContent ?? null;
const footer = () => document.querySelector('.os-by')?.textContent ?? '';

function open(s: AppState, { hash = '#osusume', target, prefs }: { hash?: string; target?: 'pwa'; prefs?: object } = {}) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  if (prefs) window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify(prefs));
  window.location.hash = hash;
  return render(<App target={target} todayFn={todayFn} />);
}

const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const pickRadio = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const tile = (name: string) => [...sheet('osusume').querySelectorAll<HTMLButtonElement>('.os-tile')].find((b) => b.querySelector('.os-tile-name')?.textContent === name)!;
const chips = () => [...document.querySelectorAll('.os-wish-chip')].map((li) => li.textContent);

const cards = () => [...document.querySelectorAll<HTMLElement>('.os-plan[data-plan]')];
const card = (theme: OsusumeTheme) => document.querySelector(`.os-plan[data-plan="${theme}"]`) as HTMLElement;
const pickedCard = () => document.querySelector('.os-plan.is-on')?.getAttribute('data-plan') ?? null;
/** カードの7日分の料理（読み上げの名前）。 */
const cardDishes = (theme: OsusumeTheme) => [...card(theme).querySelectorAll('.os-plan-days li')].map((li) => li.querySelector('.sr-only')?.textContent);
const cardsShown = () => waitFor(() => expect(cards().length).toBeGreaterThan(0), WAIT);
/** 希望の画面から、カードが出るまで進む。 */
async function make() {
  press('3つの案を見る');
  await cardsShown();
}
/** カードから、1週間の中身を開く。 */
async function openWeek(theme?: OsusumeTheme) {
  if (theme) fireEvent.click(card(theme).querySelector('input') as HTMLInputElement);
  press(/^「.+」を見る$/);
  expect(sheet('osusume-week')).toBeTruthy();
}

const row = (date: ISODate) => sheet('osusume-week').querySelector(`.os-day[data-date="${date}"]`) as HTMLElement;
const weekDishes = () => [...document.querySelectorAll('.os-day')].map((li) => li.querySelector('.os-day-name')?.textContent);
const changedRows = () => [...document.querySelectorAll('.os-day.is-changed')].map((li) => li.getAttribute('data-date'));
const swapButton = (date: ISODate) => row(date).querySelector('.os-swap') as HTMLButtonElement;
const swapChoices = (date: ISODate) => [...row(date).querySelectorAll<HTMLButtonElement>('.os-alt')];
const choiceName = (b: HTMLElement) => b.querySelector('.os-day-name')?.textContent;
const askInput = () => document.querySelector('#osusume-ask-input') as HTMLInputElement;
/** 書く欄の［送る］（下に隠れているトークの［送る］とは別）。 */
const sendButton = () => within(sheet('osusume-week')).getByRole('button', { name: '送る' }) as HTMLButtonElement;
const reply = () => document.querySelector('.os-talk .bubble--bot')?.textContent ?? null;
/** 希望を書いて送り、その返事を待つ。 */
async function say(text: string) {
  fireEvent.change(askInput(), { target: { value: text } });
  fireEvent.click(sendButton());
  await waitFor(() => expect(document.querySelector('.os-talk .bubble--user')?.textContent === text && reply()).toBeTruthy(), WAIT);
}

beforeEach(() => {
  now = MONDAY;
  window.localStorage.clear();
  window.location.hash = '';
});

afterEach(() => {
  delete (window as unknown as { claude?: unknown }).claude;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// 言い方と、希望の重ね方（osusume.ts）
// ---------------------------------------------------------------------------

describe('言い方', () => {
  it('選んだ希望の札：何も選んでいなければ「おまかせ」。選んだ国と使い切りたい物は、名前か数で言う', () => {
    const s = demo();
    const w = defaultOsusumeWish(s);
    expect(wishChips(s, defaultCatalog, w)).toEqual(['今週 5日分', '予算なし', '国はおまかせ', '時間はこだわらない']);
    expect(wishChips(s, defaultCatalog, { ...w, weekStart: '2026-11-16', weekdays: [1, 3], budget: 13000, countries: ['th', 'vn'], minutes: 30, useUp: ['cabbage', 'onion'] })).toEqual([
      '来週 2日分',
      '予算 13,000円',
      'タイとベトナム',
      '1日 30分まで',
      '使い切り キャベツ・玉ねぎ',
    ]);
    expect(wishChips(s, defaultCatalog, { ...w, minutes: null, useUp: ['cabbage', 'onion', 'carrot'] }).slice(3)).toEqual(['時間は曜日ごと', '使い切り キャベツなど3つ']);
    expect(minutesText(0)).toBe('時間はこだわらない');
    expect(mdText('2026-11-09')).toBe('11/9');
    expect(daysText(['2026-11-11', '2026-11-13'])).toBe('水・金の2日分');
  });

  it('だれが選んだか：AI・計算・頼めなかったわけ。アレルギーと食費は、いつもアプリが確かめる', () => {
    const ai = { source: 'ai' as const, title: 'タイの週' };
    const app = { source: 'rules' as const, title: '節約の週' };
    expect(sourceText([ai, ai], 'used')).toBe('料理は AI が選びました。アレルギーと食費は、アプリが確かめています。');
    expect(sourceText([ai, app], 'used')).toBe('料理は AI が選びました（「節約の週」は、アプリの計算です）。アレルギーと食費は、アプリが確かめています。');
    expect(sourceText([app], 'used')).toBe('AI の案は条件に合わなかったので、アプリの計算で選びました。');
    expect(sourceText([app], 'off')).toBe('アプリの計算で選びました（AI は使っていません）。');
    expect(sourceText([app], 'skipped')).toBe('アプリの計算で選びました（AI は使っていません）。');
    for (const why of ['expired', 'blocked', 'limited', 'none'] as const) {
      expect(sourceText([app], why), why).toContain('アプリの計算で選びました');
      expect(askMissText(why), why).toContain('AI');
    }
    expect(askMissText('off')).toBe('');
    expect(askMissText('skipped')).toBe('');
  });

  it('食費：数え方、予算が足りないとき、替える前との差', () => {
    expect(costNote(null, false)).toBe('食費は、献立で使う分の目安です。');
    expect(costNote('お弁当', true)).toBe('食費は、献立で使う分の目安です（お弁当ともう過ぎた日の分も入っています）。');
    const miss = (theme: OsusumeTheme, needed: number, kind: 'budget' | 'dishes' = 'budget') => ({ theme, title: theme, kind, needed, short: needed - 2000 });
    expect(planMissText(miss('save', 2800))).toBe('この予算では組めません。あと約800円で組めます。');
    expect(planMissText(miss('world', 0, 'dishes'))).toContain('料理が、足りませんでした');
    expect(cheapestMiss([miss('world', 3300), miss('save', 2200), miss('quick', 0, 'dishes')])?.theme).toBe('save');
    expect(cheapestMiss([miss('quick', 0, 'dishes')])).toBeNull();
    expect([yenDiffText(124), yenDiffText(-78), yenDiffText(4), yenDiffText(-4)]).toEqual(['＋約120円', '−約80円', '食費は同じくらい', '食費は同じくらい']);
  });

  it('食べない物を確かめたこと：アレルギーのある家族と、ない家族', () => {
    const { members } = demo().household;
    expect(safetyText({ members }, 3)).toBe('アレルギーは3つとも確認ずみ');
    expect(safetyText({ members }, 1)).toBe('アレルギーは確認ずみ');
    expect(safetyText({ members }, 0)).toBeNull();
    expect(safetyText({ members: members.map((m) => ({ ...m, exclusions: [] })) }, 3)).toBeNull();
    expect(safetyText({ members: members.map((m, i) => ({ ...m, exclusions: i === 0 ? [{ type: 'text' as const, text: 'パクチー' }] : [] })) }, 3)).toBe('食べない物は3つとも確認ずみ');
  });

  it('書き方の例の「◯曜は」は、その案でこれから替えられる日で作る。替えられる日がなければ、出さない', () => {
    expect(askExamples(['2026-11-10', '2026-11-12', '2026-11-13'], ['魚を増やして'])).toEqual(['魚を増やして', '木曜は早く作れるもの']);
    expect(askExamples([], ['魚を増やして'])).toEqual(['魚を増やして']);
    expect(leadText({})).toContain('「家族と設定」の答え');
    expect(staleText(null)).toBe('家族か献立が変わりました。もう一度、案を作ってください。');
  });
});

describe('希望の重ね方', () => {
  it('選び直した所だけを重ねる。もう決められない週は、選び直していないことにする', () => {
    const s = demo();
    expect(mergeWish(s, {})).toEqual(defaultOsusumeWish(s));
    expect(mergeWish(s, { budget: 7000, weekStart: '2026-11-16' })).toMatchObject({ budget: 7000, weekStart: '2026-11-16' });
    expect(mergeWish(s, { budget: 7000, weekStart: '2026-11-02' })).toMatchObject({ budget: 7000, weekStart: MONDAY });
  });

  it('案を作るときの形：押した順によらず同じ。画面に出ていない「使い切りたい物」は外す', () => {
    const s = demo();
    const w = defaultOsusumeWish(s);
    const a = tidyWish(s, defaultCatalog, { ...w, weekdays: [5, 1, 3], countries: ['vn', 'chu'], useUp: ['onion', 'cabbage', 'nothing'] });
    expect(a).toMatchObject({ weekdays: [1, 3, 5], countries: ['chu', 'vn'], useUp: ['cabbage', 'onion'] });
    expect(sameWish(a, tidyWish(s, defaultCatalog, { ...w, weekdays: [1, 3, 5], countries: ['chu', 'vn'], useUp: ['cabbage', 'onion'] }))).toBe(true);
    expect(sameWish(a, { ...a, keepMine: false })).toBe(false);
  });

  it('前の版から受け取った選びかけは、形が合うときだけ使う', () => {
    for (const ok of [{}, { budget: null, minutes: 0 }, { weekStart: MONDAY, weekdays: [1], countries: ['th'], useUp: ['x'], keepMine: false }]) expect(isWishEdit(ok), JSON.stringify(ok)).toBe(true);
    for (const bad of [null, 'x', { weekdays: [] }, { weekdays: [7] }, { budget: -1 }, { budget: '1万' }, { minutes: 1.5 }, { countries: ['xx'] }, { weekStart: '来週' }, { keepMine: 1 }]) {
      expect(isWishEdit(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it('替えた日：料理の違う日だけ', () => {
    const [a] = plansFor(demo()).plans;
    const b: Pick<OsusumePlan, 'meals'> = { meals: a.meals.map((m, i) => (i === 2 ? { ...m, dishIds: ['curry_rice'] } : m)) };
    expect(changedDays(a, b)).toEqual([a.meals[2].date]);
    expect(changedDays(a, a)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 1. 希望を選ぶ
// ---------------------------------------------------------------------------

describe('希望の画面', () => {
  it('今週の献立から開く。はじめの答えは「家族と設定」のもの。選んだだけでは、何も変わらない', () => {
    const s = demo();
    open(s, { hash: '#week' });
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^今週のおすすめ/ }));
    expect(window.location.hash).toBe('#osusume');
    expect(document.activeElement).toBe(document.querySelector('.sheet-title'));
    expect(sheet('osusume').textContent).toContain('「家族と設定」の答えを入れてあります');
    expect((screen.getByRole('radio', { name: '今週 11/9〜' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: '目安なし' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: 'こだわらない' }) as HTMLInputElement).checked).toBe(true);
    expect(tile('おまかせ').getAttribute('aria-pressed')).toBe('true');
    expect(sheet('osusume').textContent).toContain('月・火・水・木・金の5日分を決めます。');
    expect(footer()).toBe('アプリの計算で選びます（電波がなくても動きます）。');

    pickRadio('1万円');
    pickRadio('30分');
    fireEvent.click(tile('タイ'));
    expect(tile('おまかせ').getAttribute('aria-pressed')).toBe('false');
    expect(saved().household.settings).toEqual(s.household.settings);
    expect(saved().osusume).toBeUndefined();
    press('戻る');
    expect(sheet('week')).toBeTruthy();
    // もう一度開くと、選びかけが残っている
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^今週のおすすめ/ }));
    expect(tile('タイ').getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('radio', { name: '1万円' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(tile('おまかせ'));
    expect(tile('タイ').getAttribute('aria-pressed')).toBe('false');
  });

  it('日曜の夜：今週は選べず、来週になっている', () => {
    now = '2026-11-15';
    open(demo(DEMO_ONBOARDING, now));
    const past = screen.getByRole('radio', { name: '今週（残りなし）' }) as HTMLInputElement;
    expect([past.disabled, past.checked]).toEqual([true, false]);
    expect((screen.getByRole('radio', { name: '来週 11/16〜' }) as HTMLInputElement).checked).toBe(true);
    expect(sheet('osusume').textContent).toContain('月・火・水・木・金の5日分を決めます。');
  });

  it('自分で決めた日は、そのまま残す。残さないことも選べる。ぜんぶ自分で決めた週では、案を作れない', async () => {
    const s = act(demo(), { type: 'plan_dish', dishId: 'bulgogi' });
    const mine = s.meals.find((m) => m.dishIds[0] === 'bulgogi')!.date;
    expect(wishDays(s, defaultCatalog, defaultOsusumeWish(s))).toEqual({ open: s.meals.map((m) => m.date).filter((d) => d !== mine), kept: [mine] });
    const first = open(s);
    const keep = screen.getByRole('checkbox', { name: /自分で決めた日は、そのまま残す/ }) as HTMLInputElement;
    expect(keep.checked).toBe(true);
    expect(sheet('osusume').textContent).toContain('4日分を決めます。');
    await make();
    await openWeek();
    expect(row(mine).textContent).toContain('自分で決めた日');
    expect(row(mine).querySelector('.os-day-name')?.textContent).toBe(nameOf('bulgogi'));
    expect(swapButton(mine)).toBeNull();
    expect(swapButton(MONDAY)).toBeTruthy();
    press('希望を変える');
    fireEvent.click(screen.getByRole('checkbox', { name: /自分で決めた日は/ }));
    expect(sheet('osusume').textContent).toContain('月・火・水・木・金の5日分を決めます。');
    first.unmount();

    // ぜんぶの日を、自分で決めた週
    const all: AppState = { ...s, meals: s.meals.map((m) => ({ ...m, changedBy: 'user' as const })) };
    open(all);
    expect(button('3つの案を見る').disabled).toBe(true);
    expect(sheet('osusume').textContent).toContain('この週は、ぜんぶ自分で決めてあります');
  });

  it('家族に合う料理のない国は選べず、わけを書く', () => {
    const s = demo();
    const strict: AppState = {
      ...s,
      household: {
        ...s.household,
        members: s.household.members.map((m, i) => (i === 0 ? { ...m, exclusions: (['wheat', 'soy', 'milk'] as const).map((id) => ({ type: 'allergen' as const, id })) } : m)),
      },
    };
    open(strict);
    const none = [...sheet('osusume').querySelectorAll<HTMLButtonElement>('.os-tile')].filter((b) => b.textContent?.includes('合う料理なし'));
    expect(none.length).toBeGreaterThan(0);
    expect(none.every((b) => b.disabled)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 2. 3枚のカード
// ---------------------------------------------------------------------------

describe('カードの画面', () => {
  it('希望に合う案を3枚出す。カードには、料理・食費・時間・わけ。はじめの1枚を選んである。まだ何も変わらない', async () => {
    const s = demo();
    open(s);
    fireEvent.click(within(screen.getByRole('group', { name: '夕食を作る曜日' })).getByText('金'));
    fireEvent.click(within(screen.getByRole('group', { name: '夕食を作る曜日' })).getByText('土'));
    pickRadio('1万円');
    pickRadio('30分');
    fireEvent.click(tile('インド'));
    fireEvent.click(tile('タイ'));
    fireEvent.click(tile('キャベツ'));
    await make();
    expect(window.location.hash).toBe('#osusume-cards');
    const wish = { weekdays: [1, 2, 3, 4, 6] as OsusumeWish['weekdays'], budget: 10000, minutes: 30, countries: ['th', 'in'] as OsusumeWish['countries'], useUp: ['cabbage'] };
    const { plans } = plansFor(s, wish);
    expect(plans.map((p) => p.title)).toEqual(['タイとインドの週', '節約の週', '早く作れる週']);
    expect(chips()).toEqual(['今週 5日分', '予算 10,000円', 'タイとインド', '1日 30分まで', '使い切り キャベツ']);
    for (const p of plans) {
      const c = card(p.theme);
      expect(within(c).getByRole('radio', { name: p.title })).toBeTruthy();
      expect(cardDishes(p.theme)).toEqual(p.meals.map((m) => nameOf(m.dishIds[0])));
      expect(c.querySelector('.os-plan-facts')?.textContent).toMatch(new RegExp(`^食費 約[\\d,]+円1日 平均 ${p.average}分$`));
      for (const why of p.reasons) expect(c.textContent).toContain(why);
    }
    expect(pickedCard()).toBe('world');
    expect(card('world').textContent).toContain(shortDishName(nameOf(plans[0].meals[0].dishIds[0])));
    expect(sheet('osusume-cards').textContent).toContain('アレルギーは3つとも確認ずみ');
    expect(sheet('osusume-cards').textContent).toContain('アプリの計算で選びました（AI は使っていません）。食費は、献立で使う分の目安です。');
    // ほかのカードを選ぶと、下のボタンの名前も変わる
    fireEvent.click(within(card('save')).getByRole('radio'));
    expect(pickedCard()).toBe('save');
    expect(button('「節約の週」を見る')).toBeTruthy();
    expect(saved().meals.map((m) => m.dishIds)).toEqual(s.meals.map((m) => m.dishIds));
    expect(saved().household.settings).toEqual(s.household.settings);
  });

  it('［ほかの3案を見る］：違う料理の3案にする。［1つ前の3案に戻る］で戻れる', async () => {
    const s = demo();
    open(s);
    await make();
    const first = Object.fromEntries(cards().map((c) => [c.dataset.plan, cardDishes(c.dataset.plan as OsusumeTheme)]));
    press('ほかの3案を見る');
    expect(document.querySelector('.os-wait-text')?.textContent).toBe('3つの案を考えています…');
    await cardsShown();
    for (const theme of ['world', 'save', 'quick'] as const) {
      const same = cardDishes(theme).filter((n, i) => n === first[theme]?.[i]);
      expect(same.length, theme).toBeLessThan(3);
    }
    press('1つ前の3案に戻る');
    for (const theme of ['world', 'save', 'quick'] as const) expect(cardDishes(theme)).toEqual(first[theme]);
    expect(screen.queryByRole('button', { name: '1つ前の3案に戻る' })).toBeNull();
  });

  it('予算が足りなければ、案は出さず、いくらで組めるかを言う。押すと、その予算で組む', async () => {
    const s = demo();
    const { misses } = plansFor(s, { budget: 2000 });
    const cheapest = misses.reduce((a, b) => (b.needed < a.needed ? b : a));
    const dear = misses.find((m) => m.theme === 'world')!;
    open(s);
    fireEvent.change(document.querySelector('#osusume-budget-other') as HTMLInputElement, { target: { value: '2000' } });
    press('3つの案を見る');
    await waitFor(() => expect(document.querySelector('.os-plan--miss')).toBeTruthy(), WAIT);
    expect(cards()).toEqual([]);
    expect(sheet('osusume-cards').textContent).toContain(`予算 2,000円の中では、組めませんでした。いちばん安い「${cheapest.title}」なら、あと約${cheapest.short}円で組めます。`);
    expect(screen.queryByRole('button', { name: 'ほかの3案を見る' })).toBeNull();
    press(`予算を${cheapest.needed.toLocaleString('ja-JP')}円にして組む`);
    await cardsShown();
    expect(chips()[1]).toBe(`予算 ${cheapest.needed.toLocaleString('ja-JP')}円`);
    expect(cards().map((c) => c.dataset.plan)).toContain('save');
    // まだ組めない案は、いくらで組めるかだけを、カードのうしろに出す
    const miss = document.querySelector('.os-plan--miss') as HTMLElement;
    expect(miss.textContent).toContain(dear.title);
    fireEvent.click(within(miss).getByRole('button'));
    await waitFor(() => expect(card('world')).toBeTruthy(), WAIT);
    expect(cards()).toHaveLength(3);
  });

  it('同じ希望で［3つの案を見る］をもう一度押しても、直した案はそのまま。希望を変えたら、作り直す', async () => {
    open(demo());
    await make();
    await openWeek('save');
    fireEvent.click(swapButton(MONDAY));
    const pick = swapChoices(MONDAY)[0];
    const name = choiceName(pick);
    fireEvent.click(pick);
    press('戻る');
    expect(card('save').textContent).toContain('直した案');
    expect(cardDishes('save')[0]).toBe(name);
    press('希望を変える');
    press('3つの案を見る');
    expect(cardDishes('save')[0]).toBe(name);
    press('希望を変える');
    pickRadio('15分');
    await make();
    await waitFor(() => expect(chips()).toContain('1日 15分まで'), WAIT);
    expect(document.querySelector('.os-plans')?.textContent).not.toContain('直した案');
  });
});

// ---------------------------------------------------------------------------
// 3. 1週間の中身
// ---------------------------------------------------------------------------

describe('1週間の画面', () => {
  it('⇄で1日だけ替える：食費も直り、替えた日にしるしが付く。［元に戻す］で戻り、⇄にフォーカスが戻る', async () => {
    const s = demo();
    const [plan] = plansFor(s).plans;
    open(s);
    await make();
    await openWeek();
    expect(document.querySelector('.sheet-title')?.textContent).toBe('世界めぐりの週');
    expect(weekDishes()).toEqual(plan.meals.map((m) => nameOf(m.dishIds[0])));
    const total = () => document.querySelector('.os-cost .cost-total')?.textContent;
    const before = total();
    expect(swapButton(MONDAY).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(swapButton(MONDAY));
    expect(swapButton(MONDAY).getAttribute('aria-expanded')).toBe('true');
    const shown = swapChoices(MONDAY).map(choiceName);
    expect(shown).toHaveLength(3);
    // ほかの日を開くと、こちらは閉じる
    fireEvent.click(swapButton('2026-11-10'));
    expect(swapChoices(MONDAY)).toEqual([]);
    fireEvent.click(swapButton(MONDAY));
    fireEvent.click(within(row(MONDAY)).getByRole('button', { name: 'ほかの料理も見る' }));
    const more = swapChoices(MONDAY).map(choiceName);
    expect(more.filter((n) => shown.includes(n))).toEqual([]);
    // 食費が変わる料理を選ぶ
    const pick = swapChoices(MONDAY).find((b) => /約\d/.test(b.querySelector('.os-day-fact')?.textContent ?? ''))!;
    const name = choiceName(pick);
    fireEvent.click(pick);
    expect(weekDishes()[0]).toBe(name);
    expect(weekDishes().slice(1)).toEqual(plan.meals.slice(1).map((m) => nameOf(m.dishIds[0])));
    expect(changedRows()).toEqual([MONDAY]);
    expect(row(MONDAY).querySelector('.os-day-said')?.textContent).toBe(`月曜を「${name}」に替えました。元に戻す`);
    expect(total()).not.toBe(before);
    expect(document.activeElement).toBe(swapButton(MONDAY));
    press('元に戻す');
    expect(weekDishes()[0]).toBe(nameOf(plan.meals[0].dishIds[0]));
    expect(total()).toBe(before);
    expect(row(MONDAY).textContent).toContain('1つ前の献立に戻しました。');
    expect(screen.queryByRole('button', { name: '元に戻す' })).toBeNull();
    expect(document.activeElement).toBe(swapButton(MONDAY));
  });

  it('ラクする日も替えられる。出せる物をぜんぶ見たら、はじめに戻れる', async () => {
    const s = demo();
    const { plans } = plansFor(s);
    open(s);
    await make();
    for (const p of plans) {
      const raku = p.meals.find((m) => m.kind === 'raku')!.date;
      await openWeek(p.theme);
      expect(within(row(raku)).getByText('ラク日')).toBeTruthy();
      fireEvent.click(swapButton(raku));
      const shown = swapChoices(raku).map(choiceName);
      expect(shown.length, p.title).toBe(3);
      fireEvent.click(within(row(raku)).getByRole('button', { name: 'ほかの料理も見る' }));
      expect(row(raku).textContent).toContain('ほかに合う料理は、もうありません。');
      fireEvent.click(within(row(raku)).getByRole('button', { name: 'はじめの料理に戻る' }));
      expect(swapChoices(raku).map(choiceName)).toEqual(shown);
      fireEvent.click(within(row(raku)).getByRole('button', { name: 'やめる' }));
      expect(swapChoices(raku)).toEqual([]);
      press('戻る');
    }
  });

  it('書いて直す：「魚を増やして」で、替えた日と料理を返事に書く。「元に戻して」と書いても戻る', async () => {
    const s = demo();
    const [plan] = plansFor(s).plans;
    const fish = (names: (string | null | undefined)[]) => names.filter((n) => defaultCatalog.dishes.find((d) => d.name === n)?.protein === 'fish').length;
    open(s);
    await make();
    await openWeek();
    expect(sendButton().disabled).toBe(true);
    const before = weekDishes();
    await say('魚を増やして');
    expect(askInput().value).toBe('');
    expect(fish(weekDishes())).toBeGreaterThan(fish(before));
    const days = changedRows();
    expect(days.length).toBeGreaterThan(0);
    for (const d of days) expect(reply()).toContain(shortDishName(row(d!).querySelector('.os-day-name')?.textContent ?? ''));
    // 替えた日のしるしは、返事のある所（書く欄）とは別に、行にも出す。行の下の返事は出さない
    expect(document.querySelector('.os-day-said')).toBeNull();
    await say('元に戻して');
    expect(reply()).toBe('1つ前の献立に戻しました。');
    expect(weekDishes()).toEqual(plan.meals.map((m) => nameOf(m.dishIds[0])));
    await say('元に戻して');
    expect(reply()).toBe('まだ何も替えていないので、戻す所はありません。');
  });

  it('Enter で送る。変換を確定する Enter では送らない。書き方の例は、押すとそのまま送る', async () => {
    open(demo());
    await make();
    await openWeek();
    const input = askInput();
    fireEvent.change(input, { target: { value: 'もっと安く' } });
    fireEvent.compositionStart(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.compositionEnd(input);
    const composing = createEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    fireEvent(input, composing);
    expect(composing.defaultPrevented).toBe(true);
    expect(document.querySelector('.os-talk')?.textContent).toBe('');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(document.querySelector('.os-thinking')?.textContent).toBe('考えています…');
    expect(button('この1週間に決める').disabled).toBe(true);
    await waitFor(() => expect(reply()).toBeTruthy(), WAIT);
    expect(button('この1週間に決める').disabled).toBe(false);
    press('水曜は早く作れるもの');
    await waitFor(() => expect(document.querySelector('.os-talk .bubble--user')?.textContent).toBe('水曜は早く作れるもの'), WAIT);
    await waitFor(() => expect(reply()).toBeTruthy(), WAIT);
  });

  it('［変える］で希望に戻っても、案は残る。［戻る］は、1週間 → カード → 希望 → 今週の献立の順', async () => {
    open(demo(), { hash: '#week' });
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^今週のおすすめ/ }));
    await make();
    await openWeek('quick');
    const dishes = weekDishes();
    press('希望を変える');
    expect(sheet('osusume')).toBeTruthy();
    press('3つの案を見る');
    expect(pickedCard()).toBe('quick');
    await openWeek();
    expect(weekDishes()).toEqual(dishes);
    for (const to of ['osusume-cards', 'osusume', 'week']) {
      press('戻る');
      expect(sheet(to), to).toBeTruthy();
      expect(window.location.hash).toBe(`#${to}`);
    }
  });

  it('カードや1週間の画面の名前で開いても、案がなければ希望の画面にする', () => {
    for (const hash of ['#osusume-week', '#osusume-cards']) {
      const view = open(demo(), { hash });
      expect(sheet('osusume'), hash).toBeTruthy();
      expect(window.location.hash).toBe('#osusume');
      expect(notice()).toBeNull();
      view.unmount();
    }
  });
});

// ---------------------------------------------------------------------------
// 決める
// ---------------------------------------------------------------------------

describe('この1週間に決める', () => {
  it('献立・買い物リスト・家族の設定に入り、その週を見せる。次に開くと、前の答えが入っている', async () => {
    const s = demo();
    open(s, { hash: '#week' });
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^今週のおすすめ/ }));
    pickRadio('1万円');
    pickRadio('30分');
    fireEvent.click(tile('タイ'));
    await make();
    await openWeek('world');
    const dishes = weekDishes();
    press('この1週間に決める');
    const after = saved();
    expect(after.meals.map((m) => nameOf(m.dishIds[0]))).toEqual(dishes);
    expect(after.household.settings).toMatchObject({ weeklyBudget: 10000, dinnerWeekdays: [1, 2, 3, 4, 5] });
    expect(osusumeMemory(after)).toMatchObject({ countries: ['th'], theme: 'world' });
    expect(after.shopping).not.toEqual(s.shopping);
    expect(weekCost(after, defaultCatalog, MONDAY).total).toBeLessThanOrEqual(10000);
    expect(toast()).toBe('「タイの週」に決めました。買い物リストも、できています。');
    expect(window.location.hash).toBe('#week');
    expect(sheet('week').querySelector(`[data-date="${MONDAY}"]`)?.textContent).toContain(dishes[0]);
    expect(sheet('week').contains(document.activeElement)).toBe(true);
    // もう一度開く：前の答え（国・予算・時間）が入っている。作った案は残っていない
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^今週のおすすめ/ }));
    expect(sheet('osusume').textContent).toContain('前の答えを入れてあります');
    expect(tile('タイ').getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('radio', { name: '1万円' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: '30分' }) as HTMLInputElement).checked).toBe(true);
  });

  it('決めたあとの、端末の「戻る」では、もう案のない画面を飛ばして、希望の画面へ戻る', async () => {
    open(demo(), { hash: '#week' });
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^今週のおすすめ/ }));
    await make();
    await openWeek();
    press('この1週間に決める');
    expect(sheet('week')).toBeTruthy();
    reactAct(() => window.history.back());
    await waitFor(() => expect(sheet('osusume')).toBeTruthy(), WAIT);
    expect(window.location.hash).toBe('#osusume');
    expect(notice()).toBeNull();
    // もう1回で、はじめにいた今週の献立へ（希望の画面が、何度も続かない）
    reactAct(() => window.history.back());
    await waitFor(() => expect(sheet('week')).toBeTruthy(), WAIT);
    expect(window.location.hash).toBe('#week');
  });

  it('カードを見ているあいだに日付が変わったら、わけを書いて、希望の画面に戻す。選んだ希望は残る', async () => {
    open(demo(), { prefs: { clock: 'calendar' } });
    pickRadio('1万円');
    await make();
    now = '2026-11-10';
    fireEvent.focus(window);
    await waitFor(() => expect(sheet('osusume')).toBeTruthy(), WAIT);
    expect(notice()).toBe('決める日が変わりました。もう一度、案を作ってください。');
    expect(window.location.hash).toBe('#osusume');
    expect((screen.getByRole('radio', { name: '1万円' }) as HTMLInputElement).checked).toBe(true);
    await make();
    expect(chips()[0]).toBe('今週 4日分');
  });

  it('案を作ったあとに、今週の献立で1日を自分で替えたら、案は作り直す（その日は残す）', async () => {
    open(demo());
    await make();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'メニュー' })).getByRole('button', { name: /今週の献立/ }));
    const day = sheet('week').querySelector(`[data-date="${MONDAY}"]`) as HTMLElement;
    fireEvent.click(within(day).getByRole('button', { name: '差し替え' }));
    fireEvent.click(day.querySelector('.alt-option') as HTMLButtonElement);
    const mine = saved().meals[0];
    expect(mine.changedBy).toBe('user');
    fireEvent.click(within(sheet('week')).getByRole('button', { name: /^今週のおすすめ/ }));
    expect(notice()).toBeNull();
    expect(sheet('osusume').textContent).toContain('4日分を決めます。');
    await make();
    expect(cardDishes('world')[0]).toBe(findDish(saved(), defaultCatalog, mine.dishIds[0])?.name);
  });

  it('決めるまでのあいだに家族が変わっていたら、入れずに、わけを返す（選んだ希望は残す）', async () => {
    const s = demo();
    const stateRef = { current: s };
    const epochRef = { current: 0 };
    const ai = new AiReader({ rulesOnly: true });
    const hook = renderHook(() => useOsusume({ state: s, stateRef, epochRef, catalog: defaultCatalog, ai, aiMode: 'auto', aiReady: false, watching: true }));
    expect(hook.result.current.decide()).toBeNull();
    reactAct(() => hook.result.current.edit({ budget: 10000 }));
    reactAct(() => hook.result.current.make());
    await waitFor(() => expect(hook.result.current.desk).not.toBeNull(), WAIT);
    // 画面が描き直される前に、家族の1人が、案の料理を食べられなくなった
    const wheat = { type: 'allergen' as const, id: 'wheat' as const };
    const soy = { type: 'allergen' as const, id: 'soy' as const };
    stateRef.current = { ...s, household: { ...s.household, members: s.household.members.map((m, i) => (i === 0 ? { ...m, exclusions: [wheat, soy] } : m)) } };
    let r: ReturnType<typeof hook.result.current.decide> = null;
    reactAct(() => {
      r = hook.result.current.decide();
    });
    expect(r).toMatchObject({ ok: false });
    expect(hook.result.current.desk).toBeNull();
    expect(hook.result.current.notice).toMatch(/。もう一度、案を作ってください。$/);
    expect(hook.result.current.wish.budget).toBe(10000);
  });
});

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------

type JsonFn = (input: string, options?: { modelTier?: string; signal?: AbortSignal }) => Promise<unknown>;

/** 見ている人の Claude（claude.ai の中で開いたとき）のまね。 */
function mockClaude(json: JsonFn) {
  const jsonMock = vi.fn(json);
  const sample = Object.assign(vi.fn(), { json: jsonMock });
  (window as unknown as { claude?: unknown }).claude = { use: vi.fn(async (name: string) => (name === 'sample' ? sample : null)) };
  return jsonMock;
}

/** AI の答えのまね：計算の案とは違う料理を選び、わけを書く。 */
function aiAnswer(s: AppState, more: Partial<OsusumeWish> = {}) {
  const wish = { ...defaultOsusumeWish(s), ...more };
  const first = osusumePlans(s, defaultCatalog, wish, { turn: 0, avoid: [] });
  const heads = (ps: readonly OsusumePlan[]) => ps.flatMap((p) => p.meals.map((m) => m.dishIds[0]));
  const next = osusumePlans(s, defaultCatalog, wish, { turn: 1, avoid: heads(first.plans) });
  const req = osusumeAiRequest(s, defaultCatalog, wish, first, { turn: 0, avoid: [] })!;
  return {
    first,
    plans: next.plans.map((p) => {
      const dishes = p.meals.filter((m) => m.kind === 'normal').map((m) => m.dishIds[0]);
      const spare = (p.theme === 'world' ? req.world : req.dishes).filter((id) => !dishes.includes(id)).slice(0, 2);
      return { theme: p.theme, dishes: [...dishes, ...spare], reason: '' };
    }),
  };
}

const aiReady = () => waitFor(() => expect(footer()).toBe('AI が選びます。アレルギーと食費は、アプリが確かめます。'), WAIT);
const later = () => {
  let resolve: (v: unknown) => void = () => undefined;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

describe('AI に選んでもらう', () => {
  it('1回だけ頼み、答えの料理をカードにする。家族の名前とアレルギーは送らない', async () => {
    const s = demo();
    const { first, plans } = aiAnswer(s);
    const wait = later();
    const json = mockClaude(() => wait.promise);
    open(s);
    await aiReady();
    press('3つの案を見る');
    await waitFor(() => expect(document.querySelector('.os-wait-text')?.textContent).toBe('AI が、3つの案を考えています…'), WAIT);
    // 考えているあいだは、決める日の数だけ、料理の場所を出す
    expect(document.querySelectorAll('.os-plan--wait:first-child .os-wait-dot')).toHaveLength(5);
    await reactAct(async () => wait.resolve({ plans }));
    await cardsShown();
    expect(json).toHaveBeenCalledTimes(1);
    const [input, options] = json.mock.calls[0];
    expect(options?.modelTier).toBe('default');
    for (const m of s.household.members) expect(input).not.toContain(m.nickname);
    expect(input).not.toMatch(/アレルギー.{0,6}卵|egg"/);
    expect(sheet('osusume-cards').textContent).toContain('料理は AI が選びました');
    const rules = first.plans[0].meals.map((m) => nameOf(m.dishIds[0]));
    expect(cardDishes('world')).not.toEqual(rules);
    // 同じ希望なら、もう一度は頼まない。［ほかの3案を見る］では、もう1回だけ頼む
    press('希望を変える');
    press('3つの案を見る');
    expect(json).toHaveBeenCalledTimes(1);
    press('ほかの3案を見る');
    await cardsShown();
    expect(json).toHaveBeenCalledTimes(2);
  });

  it('［待たずに、アプリの計算で見る］：頼むのをやめて、計算の案を出す。あとから来た答えでは、変えない', async () => {
    const s = demo();
    const { first, plans } = aiAnswer(s);
    const wait = later();
    const json = mockClaude(() => wait.promise);
    open(s);
    await aiReady();
    press('3つの案を見る');
    await waitFor(() => expect(json).toHaveBeenCalledTimes(1), WAIT);
    press('待たずに、アプリの計算で見る');
    await cardsShown();
    expect(json.mock.calls[0][1]?.signal?.aborted).toBe(true);
    const rules = first.plans[0].meals.map((m) => nameOf(m.dishIds[0]));
    expect(cardDishes('world')).toEqual(rules);
    expect(sheet('osusume-cards').textContent).toContain('アプリの計算で選びました（AI は使っていません）。');
    await reactAct(async () => wait.resolve({ plans }));
    expect(cardDishes('world')).toEqual(rules);
    // 待たずに見た案は、同じ希望なら、そのまま
    press('希望を変える');
    press('3つの案を見る');
    expect(json).toHaveBeenCalledTimes(1);
    expect(cardDishes('world')).toEqual(rules);
  });

  it('頼めなかったときも、3枚のカードを出して、わけを書く。頼み直しは、もう一度押したときだけ', async () => {
    const s = demo();
    let code = 'rate_limited';
    const json = mockClaude(async () => {
      throw { code, message: 'x' };
    });
    open(s);
    await aiReady();
    await make();
    expect(cards()).toHaveLength(3);
    expect(sheet('osusume-cards').textContent).toContain('AI が混み合っているため、アプリの計算で選びました。');
    expect(json).toHaveBeenCalledTimes(1);
    for (const [c, text] of [
      ['session_expired', 'Claude のログインが切れているため、アプリの計算で選びました。'],
      ['upstream_error', 'AI の返事がなかったので、アプリの計算で選びました。'],
      ['sampling_disabled', 'この画面では AI を使えないため、アプリの計算で選びました。'],
    ]) {
      code = c;
      press('希望を変える');
      press('3つの案を見る');
      await waitFor(() => expect(document.querySelector('[data-sheet="osusume-cards"]')?.textContent, c).toContain(text), WAIT);
    }
    expect(json).toHaveBeenCalledTimes(4);
    // もう使えないと分かったら、希望の画面の言い方も変わり、頼まない
    press('希望を変える');
    expect(footer()).toBe('アプリの計算で選びます（電波がなくても動きます）。');
    press('3つの案を見る');
    expect(json).toHaveBeenCalledTimes(4);
  });

  it('でたらめな答え・使えない料理だけの答えは、使わない', async () => {
    const s = demo();
    const { first } = aiAnswer(s);
    let answer: unknown = { plans: [{ theme: 'world', dishes: ['なぞの料理', 'xxx'], reason: 'おいしい' }] };
    const json = mockClaude(async () => answer);
    const view = open(s);
    await aiReady();
    await make();
    expect(sheet('osusume-cards').textContent).toContain('AI の返事がなかったので、アプリの計算で選びました。');
    expect(cardDishes('world')).toEqual(first.plans[0].meals.map((m) => nameOf(m.dishIds[0])));
    view.unmount();
    answer = 'すみません、わかりません';
    open(s);
    await aiReady();
    await make();
    expect(cards()).toHaveLength(3);
    expect(json).toHaveBeenCalledTimes(2);
  });

  it('「AI を使わない」にしていれば、一度も頼まない', async () => {
    const json = mockClaude(async () => ({ plans: [] }));
    open(demo(), { prefs: { aiMode: 'off' } });
    await waitFor(() => expect((window as unknown as { claude: { use: ReturnType<typeof vi.fn> } }).claude.use).toHaveBeenCalled());
    expect(footer()).toBe('アプリの計算で選びます（電波がなくても動きます）。');
    await make();
    await openWeek();
    await say('旅行気分になれるものにして');
    expect(json).not.toHaveBeenCalled();
    expect(sheet('osusume-week').textContent).not.toContain('AI が選び');
  });

  it('書いた希望：アプリが読めれば頼まない。読めないときだけ1回頼み、名前は番号に置き換えて送る', async () => {
    const s = demo();
    let answer: unknown = { plans: [] };
    const json = mockClaude(async () => answer);
    open(s);
    await aiReady();
    await make();
    await openWeek();
    json.mockClear();
    await say('魚を増やして');
    expect(json).not.toHaveBeenCalled();
    expect(sheet('osusume-week').textContent).not.toContain('料理は AI が選び');
    press('元に戻す');
    const [plan] = plansFor(s).plans;
    const taken = new Set(plan.meals.map((m) => m.dishIds[0]));
    const other = osusumeAiRequest(s, defaultCatalog, defaultOsusumeWish(s), plansFor(s), { turn: 0, avoid: [] })!.world.find((id) => !taken.has(id) && defaultCatalog.dishById.get(id)?.protein === 'beef')!;
    answer = { changes: [{ day: '月', dish: other }], reply: 'x' };
    await say('ママが旅行気分になれるものにして');
    expect(json).toHaveBeenCalledTimes(1);
    const input = json.mock.calls[0][0];
    expect(input).toContain('<message>member_1が旅行気分になれるものにして</message>');
    expect(input).not.toContain('ママ');
    expect(changedRows()).toEqual([MONDAY]);
    expect(weekDishes()[0]).toBe(nameOf(other));
    expect(reply()).toContain(shortDishName(nameOf(other)));
    expect(sheet('osusume-week').textContent).toContain('料理は AI が選び、アレルギーと食費は、アプリが確かめました。');
  });

  it('書いた希望を考えているあいだに［やめる］：献立はそのまま。頼めなかったときは、わけを返事に足す', async () => {
    const wait = later();
    let fail = false;
    let asked = 0;
    mockClaude((input) => {
      if (!input.includes('<message>')) return Promise.resolve({ plans: [] });
      asked += 1;
      return fail ? Promise.reject({ code: 'rate_limited', message: 'x' }) : wait.promise;
    });
    open(demo());
    await aiReady();
    await make();
    await openWeek();
    const before = weekDishes();
    fireEvent.change(askInput(), { target: { value: '旅行気分になれるものにして' } });
    fireEvent.click(sendButton());
    await waitFor(() => expect(document.querySelector('.os-thinking')?.textContent).toBe('AI が考えています…やめる'), WAIT);
    expect(swapButton(MONDAY).disabled).toBe(true);
    press('やめる');
    await waitFor(() => expect(reply()).toBeTruthy(), WAIT);
    expect(weekDishes()).toEqual(before);
    fail = true;
    await say('旅行気分になれるものにして！');
    expect(reply()).toContain('AI が混み合っています。少し待ってから、もう一度送れます。');
    expect(asked).toBe(2);
  });

  it('「いつも AI」なら、アプリが読める希望も AI に頼む', async () => {
    const json = mockClaude(async () => ({ changes: [], reply: '' }));
    open(demo(), { prefs: { aiMode: 'always' } });
    await aiReady();
    await make();
    await openWeek();
    json.mockClear();
    await say('魚を増やして');
    expect(json).toHaveBeenCalledTimes(1);
    expect(json.mock.calls[0][0]).toContain('<message>魚を増やして</message>');
  });

  it('ホーム画面に置く版：同じサイトの ./api/osusume に1回だけ送る。名前も、アレルギーも入れない', async () => {
    expect(SUGGEST_TIMEOUT_MS).toBeGreaterThan(20_000);
    const s = demo();
    const { plans } = aiAnswer(s);
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => new Response(JSON.stringify(init?.method === 'POST' ? { plans } : { ok: true, llm: true }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    open(s, { target: 'pwa', prefs: { clock: 'calendar' } });
    await aiReady();
    await make();
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts.map(([url]) => url)).toEqual(['./api/osusume']);
    const body = String(posts[0][1]?.body);
    for (const m of s.household.members) expect(body).not.toContain(m.nickname);
    expect(body).not.toContain('exclusions');
    expect(JSON.parse(body)).toMatchObject({ mode: 'plans', themes: ['world', 'save', 'quick'], count: 4, text: '' });
    expect(sheet('osusume-cards').textContent).toContain('料理は AI が選びました');
  });
});
