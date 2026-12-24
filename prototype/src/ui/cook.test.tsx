// @vitest-environment jsdom
// 料理モード（作り方を1手順ずつ出す画面）：ページの進み方、タイマー、続きから開くこと、作った記録。
// 量と手順の中身は engine/recipe.test.ts と data/recipes.test.ts、折り返しは phrases.test.ts で確かめる。
import { act as flush, fireEvent, render, screen, within } from '@testing-library/react';
import type { AppState } from '../engine';
import { createInitialState, findDish, recipeOfDish, recipesOfMeal } from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import { App } from './App';
import { beepWav } from './alarm';
import type { CookSession } from './cook';
import {
  RING_MS,
  TIMER_KEEP_MS,
  clockLabel,
  clockText,
  defaultCookTarget,
  extendTimer,
  goToTimer,
  lastPage,
  openCook,
  overText,
  pageOf,
  parseCook,
  ringState,
  startTimer,
  stopTimer,
} from './cook';
import { COOK_STORAGE_KEY, STORAGE_KEY } from './storage';
import { shortDishName } from './world';

const MONDAY = '2026-11-09';
const TUESDAY = '2026-11-10';
const todayFn = () => MONDAY;
const MIN = 60_000;

const demo = () => createInitialState(DEMO_ONBOARDING, defaultCatalog, MONDAY);
const nameOf = (s: AppState, id: string) => shortDishName(findDish(s, defaultCatalog, id)?.name ?? id);
/** 月曜の献立を、その料理に替える。 */
const monday = (...dishIds: string[]): AppState => {
  const s = demo();
  return { ...s, meals: s.meals.map((m) => (m.date === MONDAY ? { ...m, dishIds, newDishIds: [] } : m)) };
};

function open(s: AppState, hash = '') {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  window.location.hash = hash;
  return render(<App todayFn={todayFn} />);
}

const saved = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as AppState;
const note = () => JSON.parse(window.localStorage.getItem(COOK_STORAGE_KEY) ?? 'null') as CookSession | null;
const cook = () => document.querySelector('.cook') as HTMLElement;
const inCook = () => within(cook());
const press = (name: string | RegExp) => fireEvent.click(inCook().getByRole('button', { name }));
const title = () => document.querySelector('#cook-title')?.textContent;
const text = () => cook().querySelector('.cook-text')?.textContent;
const strip = () => document.querySelector('.today-strip') as HTMLElement;
const pills = (where: string) => [...document.querySelectorAll(`${where} .timer-pill`)].map((p) => p.querySelector('.timer-open')?.getAttribute('aria-label'));

let play: ReturnType<typeof vi.fn>;
let pause: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  // jsdom は音を鳴らせない。鳴らした回数だけを数える。
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(play as unknown as () => Promise<void>);
  vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(pause as unknown as () => void);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('決まり（cook.ts）', () => {
  const s = demo();
  const target = { date: MONDAY, dishId: null };
  const recipes = recipesOfMeal(s, defaultCatalog, s.meals[0]);
  const fresh = () => openCook(null, s, defaultCatalog, target)!;

  it('残りの時間の書き方：秒は切り上げ、1時間からは時も書く', () => {
    expect([180_000, 179_001, 61_000, 500, 0, -5000, 90 * MIN].map(clockText)).toEqual(['3:00', '3:00', '1:01', '0:01', '0:00', '0:00', '1:30:00']);
    expect([150_000, 120_000, 40_000, 0].map(clockLabel)).toEqual(['残り2分30秒', '残り2分', '残り40秒', '時間です']);
    expect([0, -59_000, -60_000, -200_000].map(overText)).toEqual(['', '', '1分すぎました', '3分すぎました']);
  });

  it('開く：主菜の材料から。続きがあれば続きから。ぜんぶ終わっていれば、はじめから', () => {
    const first = fresh();
    expect([first.dishId, pageOf(first, recipes[0])]).toEqual([recipes[0].dishId, 0]);
    const half: CookSession = { ...first, dishId: recipes[1].dishId, pages: { [recipes[0].dishId]: 2, [recipes[1].dishId]: 1 } };
    expect(openCook(half, s, defaultCatalog, target)).toEqual(half);
    // 料理を決めて開いたら、その料理の続き
    expect(openCook(half, s, defaultCatalog, { date: MONDAY, dishId: recipes[0].dishId })?.dishId).toBe(recipes[0].dishId);
    const done: CookSession = { ...first, pages: Object.fromEntries(recipes.map((r) => [r.dishId, lastPage(r)])) };
    expect(openCook(done, s, defaultCatalog, target)?.pages).toEqual({});
    // ほかの日を開いたら、はじめから。動いているタイマーは続ける
    const timer = startTimer(half, recipes[0], 3, 0).timers;
    const other = openCook({ ...half, timers: timer }, s, defaultCatalog, { date: TUESDAY, dishId: null })!;
    expect([other.date, other.pages, other.timers]).toEqual([TUESDAY, {}, timer]);
  });

  it('作り方のない日（献立のない日・みんな外で食べる日）は開かない', () => {
    expect(openCook(null, s, defaultCatalog, { date: '2026-11-15', dishId: null })).toBeNull();
    const everyone = s.household.members.map((m) => m.id);
    const out = { ...s, meals: s.meals.map((m) => ({ ...m, absentMemberIds: everyone })) };
    expect(defaultCookTarget(out, defaultCatalog)).toBeNull();
    expect(defaultCookTarget(s, defaultCatalog)).toEqual(target);
  });

  it('ページは、手順の数が変わってもはみ出さない', () => {
    const r = recipes[0];
    expect(pageOf({ pages: { [r.dishId]: 99 } }, r)).toBe(lastPage(r));
    expect(pageOf({ pages: { [r.dishId]: -3 } }, r)).toBe(0);
    expect(pageOf({ pages: { [r.dishId]: 1.8 } }, r)).toBe(1);
  });

  it('タイマー：同じ手順では1つだけ。のばす・止める・その手順へ移る', () => {
    const r = recipes[0];
    const at = r.steps.findIndex((x) => x.minutes);
    const minutes = r.steps[at].minutes!;
    // 時間の書いていない手順では動かない
    expect(startTimer(fresh(), r, r.steps.findIndex((x) => !x.minutes), 0).timers).toEqual([]);
    const one = startTimer(startTimer(fresh(), r, at, 0), r, at, 1000);
    expect(one.timers).toEqual([{ date: MONDAY, dishId: r.dishId, step: at, name: shortDishName(r.name), endsAt: 1000 + minutes * MIN }]);
    const [t] = one.timers;
    expect(extendTimer(one, t, 2000).timers[0].endsAt).toBe(t.endsAt + MIN);
    // 時間が来たあとは、今から1分
    expect(extendTimer(one, t, t.endsAt + 5 * MIN).timers[0].endsAt).toBe(t.endsAt + 6 * MIN);
    expect(stopTimer(one, t).timers).toEqual([]);
    expect(goToTimer({ ...one, date: TUESDAY, dishId: 'x', pages: { x: 2 } }, t)).toMatchObject({ date: MONDAY, dishId: r.dishId, pages: { [r.dishId]: at + 1 } });
  });

  it('鳴らすのは、時間が来てから30秒。次に確かめる時刻も決まる', () => {
    const t = { date: MONDAY, dishId: 'a', step: 0, name: 'あ', endsAt: 10_000 };
    expect(ringState([], 0)).toEqual({ ringing: false, next: null });
    expect(ringState([t], 4000)).toEqual({ ringing: false, next: 6000 });
    expect(ringState([t], 10_000)).toEqual({ ringing: true, next: RING_MS });
    expect(ringState([t], 10_000 + RING_MS)).toEqual({ ringing: false, next: null });
    expect(ringState([t, { ...t, step: 1, endsAt: 12_000 }], 11_000)).toEqual({ ringing: true, next: 1000 });
  });

  it('覚え書き：形が違うもの・ずっと前に終わったタイマーは捨てる', () => {
    const t = { date: MONDAY, dishId: 'a', step: 0, name: 'あ', endsAt: 10_000 };
    const good: CookSession = { date: MONDAY, dishId: 'a', pages: { a: 2 }, timers: [t] };
    expect(parseCook(JSON.stringify(good), 0)).toEqual(good);
    expect(parseCook(JSON.stringify(good), t.endsAt + TIMER_KEEP_MS + 1)?.timers).toEqual([]);
    expect(parseCook(JSON.stringify({ ...good, pages: { a: 'x', b: 1 }, timers: [t, { ...t, step: -1 }, null, 3] }), 0)).toEqual({ ...good, pages: { b: 1 }, timers: [t] });
    for (const bad of [null, '', '{', '[]', '{}', JSON.stringify({ ...good, date: '11/9' }), JSON.stringify({ ...good, pages: [] })]) expect(parseCook(bad, 0), String(bad)).toBeNull();
  });

  it('音は、このアプリの中で作った、短い WAV', () => {
    const uri = beepWav();
    expect(uri.startsWith('data:audio/wav;base64,')).toBe(true);
    const bytes = atob(uri.slice(uri.indexOf(',') + 1));
    expect([bytes.slice(0, 4), bytes.slice(8, 16), bytes.slice(36, 40)]).toEqual(['RIFF', 'WAVEfmt ', 'data']);
    expect(uri.length).toBeLessThan(60_000);
  });
});

describe('料理モードの画面', () => {
  it('帯の［作り方］→ 材料 → 1手順ずつ → できあがり → つぎの料理 → 作った', () => {
    const s = demo();
    const [main, soup] = recipesOfMeal(s, defaultCatalog, s.meals[0]);
    open(s);
    const button = strip().querySelector('.strip-cook') as HTMLButtonElement;
    button.focus();
    fireEvent.click(button);
    expect(window.location.hash).toBe('#cook');
    expect(title()).toBe(nameOf(s, main.dishId));
    expect(document.activeElement?.id).toBe('cook-title');
    // うしろの画面・下のメニューには触れない
    expect(document.querySelector('.menu')?.closest('[inert]')).toBeTruthy();
    // はじめのページ：人数分の材料と、調味料
    for (const a of main.ingredients) expect(cook().textContent, a.name).toContain(a.amount);
    expect(inCook().getByRole('heading', { name: '材料' })).toBeTruthy();
    expect(inCook().getByRole('heading', { name: '調味料など' })).toBeTruthy();
    expect(inCook().queryByRole('button', { name: '前へ' })).toBeNull();

    press('作りはじめる');
    main.steps.forEach((step, i) => {
      expect(text()).toBe(step.text);
      expect(cook().querySelector('[aria-live="polite"]')?.textContent).toBe(`手順${i + 1}、全部で${main.steps.length}。${step.text}`);
      // その手順で使うものと量が、その場で分かる
      const uses = cook().querySelector('.cook-uses')?.textContent ?? '';
      for (const u of step.use) expect(uses, `${i + 1} ${u.shortName}`).toContain(u.amount);
      // 「つぎ」に、次の手順
      if (main.steps[i + 1]) expect(cook().querySelector('.cook-next')?.textContent).toBe(`つぎ${main.steps[i + 1].text}`);
      press(i === main.steps.length - 1 ? 'できた' : '次へ');
    });
    expect(text()).toBe('できあがり');
    expect(cook().textContent).toContain('あと1品あります');
    // 主菜のあとは、副菜・汁物へ
    fireEvent.click(cook().querySelector('.cook-btn--name') as HTMLElement);
    expect(title()).toBe(nameOf(s, soup.dishId));
    press('作りはじめる');
    for (let i = 0; i < soup.steps.length; i++) press(i === soup.steps.length - 1 ? 'できた' : '次へ');
    expect(saved().history).toEqual([]);
    press('作った');
    expect(cook()).toBeNull();
    expect(saved().meals[0].status).toBe('cooked');
    expect(saved().history).toMatchObject([{ date: MONDAY, status: 'cooked', dishIds: s.meals[0].dishIds }]);
    expect(note()?.pages).toEqual({});
    // 作り終えた日の帯には、［作り方］を出さない
    expect(strip().querySelector('.strip-cook')).toBeNull();
  });

  it('［戻る］で元の画面に戻り、フォーカスは押したボタンへ。もう一度開くと続きから（アプリを開き直しても）', () => {
    const s = demo();
    const first = open(s);
    const button = strip().querySelector('.strip-cook') as HTMLButtonElement;
    button.focus();
    fireEvent.click(button);
    press('作りはじめる');
    press('次へ');
    const at = text();
    press('戻る');
    expect(cook()).toBeNull();
    expect(document.activeElement).toBe(strip().querySelector('.strip-cook'));
    fireEvent.click(strip().querySelector('.strip-cook') as HTMLElement);
    expect(text()).toBe(at);
    first.unmount();
    render(<App todayFn={todayFn} />); // #cook のまま開き直す
    expect(text()).toBe(at);
  });

  it('矢印のキーでも進める・戻れる（ほかのキーと一緒のときは何もしない）。前へでも戻れる', () => {
    open(demo(), '#cook');
    const key = (k: string, more = {}) => fireEvent.keyDown(window, { key: k, ...more });
    key('ArrowLeft');
    expect(cook().querySelector('.cook-ready')).toBeTruthy();
    key('ArrowRight', { altKey: true });
    expect(cook().querySelector('.cook-ready')).toBeTruthy();
    key('ArrowRight');
    key('ArrowRight');
    const two = text();
    press('前へ');
    expect(text()).not.toBe(two);
    key('ArrowRight');
    expect(text()).toBe(two);
  });

  it('主菜・副菜は上の札で行き来でき、進んだ所をそれぞれ覚えている。できた料理には印', () => {
    const s = demo();
    const [main, side] = recipesOfMeal(s, defaultCatalog, s.meals[0]);
    open(s, '#cook');
    const tabs = () => inCook().getByRole('list', { name: '11/9(月)の料理' });
    const tab = (id: string) => within(tabs()).getByRole('button', { name: new RegExp(nameOf(s, id)) });
    press('作りはじめる');
    press('次へ');
    fireEvent.click(tab(side.dishId));
    expect(tab(side.dishId).getAttribute('aria-current')).toBe('true');
    expect(cook().querySelector('.cook-ready')).toBeTruthy();
    fireEvent.click(tab(main.dishId));
    expect(text()).toBe(main.steps[1].text);
    for (let i = 1; i < main.steps.length; i++) press(i === main.steps.length - 1 ? 'できた' : '次へ');
    expect(within(tab(main.dishId)).getByLabelText('できあがり')).toBeTruthy();
  });

  it('子どもの分を取り分ける手順には「子どもの分」の札。大人だけの家族には、その手順を出さない', () => {
    const s = monday('mabo_tofu');
    const steps = recipeOfDish(s, defaultCatalog, 'mabo_tofu')!.steps;
    expect(steps.filter((x) => x.kids)).toHaveLength(1);
    const first = open(s, '#cook');
    press('作りはじめる');
    for (const step of steps) {
      expect(!!inCook().queryByText('子どもの分')).toBe(!!step.kids);
      if (step !== steps.at(-1)) press('次へ');
    }
    first.unmount();
    window.localStorage.clear();

    const adults = { ...s, household: { ...s.household, members: s.household.members.filter((m) => m.ageBand === 'adult') } };
    const fewer = recipesOfMeal(adults, defaultCatalog, adults.meals[0])[0].steps;
    expect(fewer.some((x) => x.kids)).toBe(false);
    expect(fewer).toHaveLength(steps.length - 1);
  });

  it('まだ先の日の献立は、作った記録を付けられない（［とじる］）。作った日も、作り方は見られる', () => {
    const s = demo();
    open(s, '#week');
    const tuesday = s.meals.find((m) => m.date === TUESDAY)!;
    const day = (d: string) => within(document.querySelector(`[data-sheet="week"] [data-date="${d}"]`) as HTMLElement);
    fireEvent.click(day(TUESDAY).getByRole('button', { name: '作り方を見る' }));
    const n = recipesOfMeal(s, defaultCatalog, tuesday).length;
    for (let i = 0; i < n; i++) {
      press('作りはじめる');
      while (inCook().queryByRole('button', { name: '次へ' })) press('次へ');
      press('できた');
      if (i < n - 1) fireEvent.click(cook().querySelector('.cook-btn--name') as HTMLElement);
    }
    expect(cook().textContent).toContain('11/10(火)の献立です。当日に［作った］を押せます。');
    expect(inCook().queryByRole('button', { name: '作った' })).toBeNull();
    press('とじる');
    expect(document.querySelector('[data-sheet="week"]')).toBeTruthy();
    expect(saved().history).toEqual([]);
    fireEvent.click(day(MONDAY).getByRole('button', { name: '作った' }));
    expect(day(MONDAY).getByRole('button', { name: '作り方を見る' })).toBeTruthy();
  });

  it('はじめての国の料理を作り終えたら、料理パスポートを開いてスタンプを見せる。［戻る］で、料理モードの前の画面へ', () => {
    open(monday('bulgogi'), '#week');
    fireEvent.click(within(document.querySelector(`[data-sheet="week"] [data-date="${MONDAY}"]`) as HTMLElement).getByRole('button', { name: '作り方を見る' }));
    press('作りはじめる');
    while (inCook().queryByRole('button', { name: '次へ' })) press('次へ');
    press('できた');
    press('作った');
    expect(window.location.hash).toBe('#passport');
    expect(document.querySelector('.stamp.is-fresh')?.getAttribute('data-country')).toBe('kr');
    expect(document.querySelector('.toast-region')?.textContent).toContain('韓国のスタンプを押しました');
    fireEvent.click(screen.getByRole('button', { name: '戻る' }));
    expect(document.querySelector('[data-sheet="week"]')).toBeTruthy();
  });

  it('開いているあいだに献立が変わって、作り方がなくなっても、画面は出る', () => {
    const s = demo();
    window.localStorage.setItem(COOK_STORAGE_KEY, JSON.stringify({ date: '2026-11-02', dishId: 'gyoza', pages: { gyoza: 3 }, timers: [] }));
    open({ ...s, meals: [] }, '#cook');
    // 見せるものがないので、トークに戻る
    expect(cook()).toBeNull();
    expect(screen.getByRole('log', { name: 'トーク' })).toBeTruthy();
  });

  it('名前だけのわが家の定番には、［作り方を見る］を出さない（材料も手順もないので）', () => {
    const s = demo();
    const custom = { ...findDish(s, defaultCatalog, 'shogayaki')!, id: 'custom_1', name: 'うちの焼きそば' };
    const own: AppState = {
      ...s,
      household: { ...s.household, customDishes: [custom] },
      meals: s.meals.map((m) => (m.date === MONDAY ? { ...m, dishIds: ['custom_1'] } : m)),
    };
    open(own, '#week');
    const day = document.querySelector(`[data-sheet="week"] [data-date="${MONDAY}"]`) as HTMLElement;
    expect(day.textContent).toContain('うちの焼きそば');
    expect(within(day).queryByRole('button', { name: '作り方を見る' })).toBeNull();
  });
});

describe('タイマー', () => {
  const START = new Date(2026, 10, 9, 17, 30);
  const tick = (ms: number) => flush(() => vi.advanceTimersByTime(ms));

  /** 月曜の主菜の、はじめて時間の出てくる手順を開く。 */
  function atTimer() {
    vi.useFakeTimers({ now: START });
    const s = demo();
    const [main] = recipesOfMeal(s, defaultCatalog, s.meals[0]);
    const step = main.steps.findIndex((x) => x.minutes);
    const view = open(s, '#cook');
    press('作りはじめる');
    for (let i = 0; i < step; i++) press('次へ');
    return { s, main, step, minutes: main.steps[step].minutes!, view };
  }
  const clock = () => cook().querySelector('.cook-clock')?.textContent;

  it('［はかる］で動き、のばせて、時間になると音で知らせる。［止める］で音も止まる', () => {
    const { minutes } = atTimer();
    expect(clock()).toBe(`${minutes}:00`);
    press('はかる');
    // 押した中で、音を一度用意する（iPhone は、押していないときに初めての音を鳴らせない）
    expect(play).toHaveBeenCalledTimes(1);
    tick(MIN);
    expect(clock()).toBe(`${minutes - 1}:00`);
    press('＋1分');
    expect(clock()).toBe(`${minutes}:00`);
    tick(minutes * MIN - 1000);
    expect(clock()).toBe('0:01');
    expect(play).toHaveBeenCalledTimes(1);
    tick(1100);
    expect(clock()).toBe('時間です');
    expect(play).toHaveBeenCalledTimes(2);
    expect(inCook().getByRole('group', { name: 'タイマー、時間です' })).toBeTruthy();
    pause.mockClear();
    press('止める');
    expect(pause).toHaveBeenCalled();
    expect(clock()).toBe(`${minutes}:00`);
    expect(inCook().getByRole('button', { name: 'はかる' })).toBeTruthy();
  });

  it('止めなくても、30秒で鳴りやむ。時間が過ぎたことは、出し続ける', () => {
    const { minutes } = atTimer();
    press('はかる');
    tick(minutes * MIN + 100);
    expect(play).toHaveBeenCalledTimes(2);
    pause.mockClear();
    tick(RING_MS + 100);
    expect(pause).toHaveBeenCalled();
    tick(2 * MIN);
    expect(clock()).toBe('時間です');
    expect(cook().querySelector('.cook-timer-key')?.textContent).toBe('2分すぎました');
  });

  it('次の手順・ほかの料理・ほかの画面でも札で残りを出し、押すとその手順に戻る。×で止められる', () => {
    const { s, main, step, minutes } = atTimer();
    const name = nameOf(s, main.dishId);
    press('はかる');
    expect(pills('.timers--cook')).toEqual([]); // 今見ている手順のものは、札にしない
    press(/^(次へ|できた)$/);
    expect(pills('.timers--cook')).toEqual([`${name}のタイマー、残り${minutes}分`]);
    press('戻る');
    expect(pills('.timers--bar')).toEqual([`${name}のタイマー、残り${minutes}分`]);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'メニュー' })).getByRole('button', { name: '買い物リスト' }));
    tick(30_000);
    expect(pills('.timers--bar')).toEqual([`${name}のタイマー、残り${minutes - 1}分30秒`]);
    fireEvent.click(screen.getByRole('button', { name: `${name}のタイマー、残り${minutes - 1}分30秒` }));
    expect(text()).toBe(main.steps[step].text);
    press('戻る');
    expect(document.querySelector('[data-sheet="shopping"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `${name}のタイマーを止める` }));
    expect(document.querySelector('.timers--bar')).toBeNull();
    expect(note()?.timers).toEqual([]);
  });

  it('開き直しても続く。［作った］を押したら、その日のタイマーは消える', () => {
    const { main, step, minutes, view } = atTimer();
    press('はかる');
    tick(MIN);
    view.unmount();
    vi.setSystemTime(new Date(START.getTime() + 2 * MIN));
    render(<App todayFn={todayFn} />);
    expect(clock()).toBe(`${minutes - 2}:00`);
    expect(note()?.timers).toMatchObject([{ date: MONDAY, dishId: main.dishId, step }]);
    press('戻る');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'メニュー' })).getByRole('button', { name: '今週の献立' }));
    fireEvent.click(within(document.querySelector(`[data-sheet="week"] [data-date="${MONDAY}"]`) as HTMLElement).getByRole('button', { name: '作り方を見る' }));
    for (let guard = 0; guard < 40 && !inCook().queryByRole('button', { name: '作った' }); guard++) {
      fireEvent.click([...cook().querySelectorAll('.cook-foot .cook-btn')].at(-1) as HTMLElement);
    }
    press('作った');
    expect(note()?.timers).toEqual([]);
    expect(document.querySelector('.timers--bar')).toBeNull();
  });
});
