// @vitest-environment jsdom
// 3D の絵を入れて作り直した画面の部品：トークの上の帯（今日の夕食・今日の買い物）、いつも出ている下のメニュー、週の一覧、
// 買い物の進みぐあいと使う日、設定の目次、はじめの画面のポイント。絵は飾りで、名前はいつも文字で書く（alt は空）。
// 食材・料理と絵の対応は art.test.ts で確かめる。
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Action, AppState } from '../engine';
import { advanceDay, applyAction, createInitialState, findDish } from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import { App } from './App';
import { artUrl, ingredientArt } from './art';
import { NO_DINNER_TEXT, stripMeal } from './lib';
import { STORAGE_KEY, UI_STORAGE_KEY } from './storage';
import { SETTINGS_INDEX } from './components/HouseholdSheet';
import { useDaysText } from './components/ShoppingSheet';
import { stripLabel } from './components/TodayStrip';
import { WELCOME_POINTS, Welcome } from './components/Welcome';

const MONDAY = '2026-11-09';
const todayFn = () => MONDAY;

function demo(days = 0): AppState {
  let s = createInitialState(DEMO_ONBOARDING, defaultCatalog, MONDAY);
  for (let i = 0; i < days; i++) s = advanceDay(s, defaultCatalog).state;
  return s;
}

const act = (s: AppState, a: Action) => applyAction(s, defaultCatalog, a).state;

/** その状態を保存しておいて、アプリを開く。 */
function open(s: AppState) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  return render(<App todayFn={todayFn} />);
}

function saved(): AppState {
  return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as AppState;
}

const menu = () => screen.getByRole('navigation', { name: 'メニュー' });
const tile = (name: string) => within(menu()).getByRole('button', { name });
const strip = () => document.querySelector('.today-strip') as HTMLElement | null;
const sheet = (id: string) => document.querySelector(`[data-sheet="${id}"]`) as HTMLElement;
const nameOf = (s: AppState, id: string) => findDish(s, defaultCatalog, id)?.name ?? id;

/** いま印の付いているメニュー（1つだけのはず）。 */
function currentTiles(): string[] {
  return [...menu().querySelectorAll('[aria-current="page"]')].map((b) => b.textContent ?? '');
}

/** 絵はどれも飾り（alt が空で、読み上げない）。名前のない絵（alt なし）があれば落とす。 */
function expectDecorative(): void {
  const imgs = [...document.querySelectorAll('img')];
  expect(imgs.length).toBeGreaterThan(0);
  expect(imgs.filter((i) => i.getAttribute('alt') !== '')).toEqual([]);
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
});

describe('トークの上の帯（今日の夕食・今日の買い物）', () => {
  it('今日の夕食の名前と時間を出し、押すと今週の献立が開く（フォーカスは見出し、戻ると帯のボタン）', () => {
    const s = demo();
    open(s);
    const row = strip()?.querySelector('.strip-meal') as HTMLButtonElement;
    expect(row.textContent).toContain('今日の夕食');
    expect(row.textContent).toContain(nameOf(s, s.meals[0].dishIds[0]));
    expect(row.textContent).toMatch(/\d+分/);
    row.focus();
    fireEvent.click(row);
    expect(sheet('week')).toBeTruthy();
    expect(document.activeElement).toBe(document.querySelector('.sheet-title'));
    expect(currentTiles()).toEqual(['今週の献立']);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(strip()?.querySelector('.strip-meal'));
  });

  it('買い物の日だけ、のこりの数を出す。押すとその日のリストが開き、ぜんぶ買ったら消える', () => {
    const s = demo();
    open(s);
    const list = s.shopping.find((l) => l.date === MONDAY);
    if (!list) throw new Error('月曜は買い物の日のはず');
    const row = () => strip()?.querySelector('.strip-shop') as HTMLButtonElement | null;
    expect(row()?.textContent).toBe(`今日の買い物のこり${list.items.length}品`);
    fireEvent.click(row() as HTMLButtonElement);
    expect(sheet('shopping').querySelector('.tab[aria-pressed="true"]')?.textContent).toContain('11/9(月)');
    for (const box of within(sheet('shopping')).getAllByRole('checkbox')) fireEvent.click(box);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(row()).toBeNull();
    // 夕食の行は残る
    expect(strip()?.querySelector('.strip-meal')).toBeTruthy();
  });

  it('買い物の日でなければ、買い物の行は出さない', () => {
    const s = demo(1);
    expect(s.shopping.some((l) => l.date === s.today)).toBe(false);
    open(s);
    expect(strip()?.querySelector('.strip-shop')).toBeNull();
  });

  it('作った日は「作った」の印、みんな外で食べる日は「夕食なし」（料理の名前や時間は出さない）', () => {
    const s = demo();
    const first = open(act(s, { type: 'cooked', date: MONDAY }));
    expect(strip()?.querySelector('.badge--cooked')?.textContent).toBe('作った');
    first.unmount();

    const everyone = s.household.members.map((m) => m.id);
    open({ ...s, meals: s.meals.map((m, i) => (i === 0 ? { ...m, absentMemberIds: everyone } : m)) });
    const row = strip()?.querySelector('.strip-meal') as HTMLElement;
    expect(row.textContent).toContain(NO_DINNER_TEXT);
    expect(row.textContent).not.toContain(nameOf(s, s.meals[0].dishIds[0]));
    expect(row.textContent).not.toMatch(/\d分/);
  });

  it('今日の献立がなければ、次の夕食を日付つきで出す（過ぎた日は出さない）', () => {
    const s = demo();
    expect(stripMeal(s)?.date).toBe(MONDAY);
    expect(stripMeal({ ...s, today: '2026-11-10' })?.date).toBe('2026-11-10');
    // 土曜：今週の献立は終わり。来週の献立ができていれば、来週の月曜
    const over = { ...s, today: '2026-11-14' };
    expect(stripMeal(over)).toBeNull();
    const next = { ...over, meals: [...s.meals, { ...s.meals[0], date: '2026-11-16' }] };
    expect(stripMeal(next)?.date).toBe('2026-11-16');
    expect(stripLabel('2026-11-14', '2026-11-14')).toBe('今日の夕食');
    expect(stripLabel('2026-11-15', '2026-11-16')).toBe('明日の夕食 11/16(月)');
    expect(stripLabel('2026-11-14', '2026-11-16')).toBe('次の夕食 11/16(月)');
  });

  it('今日・明日の夕食も今日の買い物もなければ、帯ごと出さない', () => {
    const s = demo();
    open({ ...s, meals: [], shopping: [] });
    expect(strip()).toBeNull();
    expect(screen.getByRole('log', { name: 'トーク' })).toBeTruthy();
  });
});

describe('下のメニュー（いつも出ている）', () => {
  it('5つのボタンがあり、今の画面にだけ印が付く。画面を開いたままほかの画面へ移れる', () => {
    open(demo());
    expect(within(menu()).getAllByRole('button').map((b) => b.textContent)).toEqual(['トーク', '今日のごはん', '今週の献立', '買い物リスト', '家族と設定']);
    expect(currentTiles()).toEqual(['トーク']);
    fireEvent.click(tile('買い物リスト'));
    expect(currentTiles()).toEqual(['買い物リスト']);
    fireEvent.click(tile('家族と設定'));
    expect(sheet('shopping')).toBeNull();
    expect(sheet('household')).toBeTruthy();
    expect(currentTiles()).toEqual(['家族と設定']);
    fireEvent.click(tile('トーク'));
    expect(document.querySelector('.sheet')).toBeNull();
    expect(currentTiles()).toEqual(['トーク']);
  });

  it('［今日のごはん］は、ほかの画面からでもトークに移って、今日の献立のカードを出す', () => {
    open(demo());
    fireEvent.click(tile('今週の献立'));
    const before = saved().chat.length;
    fireEvent.click(tile('今日のごはん'));
    expect(document.querySelector('.sheet')).toBeNull();
    expect(saved().chat.length).toBeGreaterThan(before);
    expect(saved().chat.at(-1)?.card).toEqual({ kind: 'meal', date: MONDAY });
    expect(currentTiles()).toEqual(['トーク']);
  });

  it('案内を重ねて開いているあいだは、メニューも押せない（inert）', () => {
    open(demo());
    fireEvent.click(screen.getByRole('button', { name: 'このプロトタイプについて' }));
    expect(document.querySelector('.menu')?.hasAttribute('inert')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(menu().hasAttribute('inert')).toBe(false);
  });
});

describe('トークは、いちばん下に留まる', () => {
  // jsdom には高さがないので、トーク（.log）の高さと、大きさの変化の知らせ（ResizeObserver）を作って、開いたときの動きをまねる。
  const HEIGHT = 500;
  let content = 1800;
  let top = 0;
  let resized: (() => void)[] = [];
  const isLog = (el: Element) => el.classList.contains('log');
  const kept: [string, PropertyDescriptor | undefined][] = [];
  const define = (key: string, get: (this: Element) => number, set?: (this: Element, v: number) => void) => {
    kept.push([key, Object.getOwnPropertyDescriptor(Element.prototype, key)]);
    Object.defineProperty(Element.prototype, key, { configurable: true, get, set });
  };

  beforeEach(() => {
    [content, top, resized] = [1800, 0, []];
    define('clientHeight', function () { return isLog(this) ? HEIGHT : 0; });
    define('scrollHeight', function () { return isLog(this) ? content : 0; });
    define('scrollTop', function () { return isLog(this) ? top : 0; }, function (v) { if (isLog(this)) top = Math.max(0, Math.min(v, content - HEIGHT)); });
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: () => void) { resized.push(cb); }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const [key, d] of kept.splice(0)) {
      if (d) Object.defineProperty(Element.prototype, key, d);
      else delete (Element.prototype as unknown as Record<string, unknown>)[key];
    }
  });
  const log = () => document.querySelector('.log') as HTMLElement;
  const scrolled = () => fireEvent.scroll(log());
  const grow = (px: number) => { content += px; };
  const observed = () => resized.forEach((cb) => cb());

  it('下まで送った知らせより先に中身が伸びても（文字のフォントが入ったとき）、いちばん下まで送り直す', () => {
    open(demo());
    expect(top).toBe(content - HEIGHT);
    grow(100);
    scrolled();
    observed();
    expect(top).toBe(content - HEIGHT);
  });

  it('人が上へ送ったあとは、中身が伸びても動かさない。下まで戻すと、また留まる', () => {
    open(demo());
    scrolled();
    top = 700;
    scrolled();
    grow(100);
    scrolled();
    observed();
    expect(top).toBe(700);
    top = content - HEIGHT;
    scrolled();
    grow(100);
    observed();
    expect(top).toBe(content - HEIGHT);
  });
});

describe('知らせを出す場所', () => {
  it('トークでは上の帯のすぐ下（top を決める）、ほかの画面では下のメニューの上（top を決めない）', () => {
    open(demo());
    const region = document.querySelector('.toast-region') as HTMLElement;
    fireEvent.click(screen.getByRole('button', { name: /翌日へ進む/ }));
    expect(region.textContent).toContain('11/10(火)になりました。');
    expect(region.style.top).not.toBe('');
    fireEvent.click(tile('今週の献立'));
    expect(region.style.top).toBe('');
  });
});

describe('週の一覧（今週の献立の上）', () => {
  it('その週の夕食を1日ずつ出し、今日に印を付ける。押すとその日のカードにフォーカスが移る', () => {
    const s = act(demo(), { type: 'cooked', date: MONDAY });
    open(advanceDay(s, defaultCatalog).state);
    fireEvent.click(tile('今週の献立'));
    const list = within(sheet('week')).getByRole('list', { name: 'この週の夕食' });
    const buttons = within(list).getAllByRole('button');
    expect(buttons).toHaveLength(5);
    expect(buttons[0].getAttribute('aria-label')).toBe(`11/9(月)（作った） ${nameOf(s, s.meals[0].dishIds[0])}`);
    expect(buttons.map((b) => b.getAttribute('aria-current'))).toEqual([null, 'date', null, null, null]);
    expect(buttons[1].textContent).toContain('今日');
    fireEvent.click(buttons[3]);
    const card = sheet('week').querySelector('[data-date="2026-11-12"]') as HTMLElement;
    expect(card.contains(document.activeElement)).toBe(true);
  });

  it('みんな外で食べる日は、料理の名前を出さず「夕食なし」', () => {
    const s = demo();
    const everyone = s.household.members.map((m) => m.id);
    open({ ...s, meals: s.meals.map((m, i) => (i === 2 ? { ...m, absentMemberIds: everyone } : m)) });
    fireEvent.click(tile('今週の献立'));
    const buttons = within(within(sheet('week')).getByRole('list', { name: 'この週の夕食' })).getAllByRole('button');
    expect(buttons[2].getAttribute('aria-label')).toBe('11/11(水) 夕食なし');
    expect(buttons[2].textContent).toBe('水夕食なし');
  });
});

describe('買い物リスト', () => {
  it('useDaysText：買い物の日から1週間のうちは曜日だけ、それより先の日があれば日付も書く', () => {
    expect(useDaysText('2026-12-22', ['2026-12-22'])).toBe('火に使う');
    expect(useDaysText('2026-12-22', ['2026-12-24', '2026-12-28'])).toBe('木・月に使う');
    expect(useDaysText('2026-12-22', ['2026-12-22', '2026-12-29'])).toBe('12/22(火)・12/29(火)に使う');
    // 買い物の日より前の日（ふつうはない）は、曜日だけだと次の週の日に読める
    expect(useDaysText('2026-12-22', ['2026-12-21'])).toBe('12/21(月)に使う');
  });

  it('のこりの数と、買った数を文字で出す。ぜんぶ買ったらそう書く', () => {
    open(demo());
    fireEvent.click(tile('買い物リスト'));
    const el = sheet('shopping');
    const boxes = within(el).getAllByRole('checkbox');
    const n = boxes.length;
    const left = () => el.querySelector('.buy-left')?.textContent;
    const sum = () => el.querySelector('.list-sum')?.textContent;
    expect(left()).toBe(`のこり${n}品`);
    expect(sum()).toBe(`全部で${n}品`);
    fireEvent.click(boxes[0]);
    expect(left()).toBe(`のこり${n - 1}品`);
    expect(sum()).toBe(`${n}品のうち1品を買いました`);
    for (const b of boxes.slice(1)) fireEvent.click(b);
    expect(left()).toBe('ぜんぶ買いました');
    expect(el.querySelector('.buy-progress')?.classList.contains('is-done')).toBe(true);
  });

  it('買う物がなければ、そう書く（棒と「全部で0品」は出さない）', () => {
    const s = demo();
    open({ ...s, shopping: s.shopping.map((l) => ({ ...l, items: [] })) });
    fireEvent.click(tile('買い物リスト'));
    expect(sheet('shopping').querySelector('.buy-left')?.textContent).toBe('買う物はありません');
    expect(sheet('shopping').querySelector('.buy-bar')).toBeNull();
    expect(sheet('shopping').querySelector('.list-sum')).toBeNull();
  });

  it('どの行にも、その食材の絵が付く（読み上げの名前は、名前と量だけ）', () => {
    const s = demo();
    open(s);
    fireEvent.click(tile('買い物リスト'));
    const list = s.shopping[0];
    const rows = [...sheet('shopping').querySelectorAll('li.item')];
    expect(rows).toHaveLength(list.items.length);
    for (const item of list.items) {
      const row = rows.find((r) => r.querySelector('.item-name')?.textContent === item.name) as HTMLElement;
      expect(row.querySelector('.item-art')?.getAttribute('src'), item.name).toBe(artUrl(ingredientArt(item.ingredientId) ?? ''));
      expect(within(row).getByRole('checkbox', { name: new RegExp(`^${item.name}`) })).toBeTruthy();
    }
  });
});

describe('設定の目次', () => {
  it('どの項目も、同じ絵の付いた見出しへ送る（フォーカスも移る）', () => {
    open(demo());
    fireEvent.click(tile('家族と設定'));
    const toc = within(sheet('household')).getByRole('navigation', { name: '設定の目次' });
    expect(within(toc).getAllByRole('button').map((b) => b.textContent)).toEqual(SETTINGS_INDEX.map((s) => s.label));
    for (const s of SETTINGS_INDEX) {
      const heading = document.getElementById(s.id) as HTMLElement;
      expect(heading?.classList.contains('block-title'), s.id).toBe(true);
      expect(heading.querySelector('img')?.getAttribute('src'), s.id).toBe(artUrl(s.art));
      fireEvent.click(within(toc).getByRole('button', { name: s.label }));
      expect(document.activeElement, s.id).toBe(heading);
    }
  });

  it('注意（大切なお知らせ）は、目次のすぐ下に、いつも出す', () => {
    open(demo());
    fireEvent.click(tile('家族と設定'));
    const body = sheet('household').querySelector('.sheet-body') as HTMLElement;
    expect(body.children[0].getAttribute('aria-label')).toBe('設定の目次');
    expect(body.children[1].textContent).toContain('アプリは除外の補助で、アレルギーの安全を保証するものではありません');
  });
});

describe('絵は飾り（名前は文字で書く）', () => {
  it('トーク・今週の献立・買い物リスト・家族と設定・案内の絵は、どれも alt が空', () => {
    open(demo());
    expectDecorative();
    for (const name of ['今週の献立', '買い物リスト', '家族と設定', 'トーク']) {
      fireEvent.click(tile(name));
      expectDecorative();
    }
    fireEvent.click(screen.getByRole('button', { name: 'このプロトタイプについて' }));
    expect(document.querySelector('.about-hero')?.getAttribute('src')).toBe(artUrl('hero'));
    expectDecorative();
  });

  it('初回設定：見出し・選ぶ札の読み上げの名前は文字だけで、買い物の回数は絵の数でも分かる', () => {
    render(<App todayFn={todayFn} />);
    window.location.hash = '#start';
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(screen.getByRole('heading', { name: '① 家族を教えてください' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: 'あきこ' } });
    fireEvent.click(screen.getByRole('button', { name: 'できた' }));
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    expect(screen.getByRole('heading', { name: '② 食事と買い物' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^朝・昼・夕/ }).closest('label')?.querySelectorAll('.radio-arts img')).toHaveLength(3);
    const bags = (name: RegExp) => screen.getByRole('radio', { name }).closest('label')?.querySelectorAll('.radio-arts img').length;
    expect([bags(/^毎日/), bags(/^週2回/), bags(/^週1回まとめて/)]).toEqual([5, 2, 1]);
    expectDecorative();
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    expect(screen.getByRole('heading', { name: '③ 好みと定番' })).toBeTruthy();
    // 国の料理の3つのボタンは、国の名前だけで呼べる（絵は名前に入らない）
    expect(screen.getByRole('radiogroup', { name: '和食' })).toBeTruthy();
    expectDecorative();
  });

  it('はじめの画面：することを3つ、絵と文字で出し、始めるボタンはいつも下に出しておく', () => {
    const onStart = vi.fn();
    render(<Welcome guide="none" onInstall={() => {}} onStart={onStart} />);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(WELCOME_POINTS.map((p) => p.title + p.text));
    for (const p of WELCOME_POINTS) expect(artUrl(p.art), p.art).toBeTruthy();
    expect(document.querySelector('.welcome-hero')?.getAttribute('src')).toBe(artUrl('hero'));
    const start = screen.getByRole('button', { name: '自分の家族で始める' });
    // 送る中身（.welcome-body）の外にあるので、下まで送らなくても押せる
    expect(start.closest('.welcome-body')).toBeNull();
    fireEvent.click(start);
    expect(onStart).toHaveBeenCalledTimes(1);
    expectDecorative();
  });

  it('iPhone では、ホーム画面に追加する案内を先に出し、始めるボタンは送った先のいちばん下', () => {
    render(<Welcome guide="ios" onInstall={() => {}} onStart={() => {}} />);
    const start = screen.getByRole('button', { name: '自分の家族で始める' });
    expect(start.closest('.welcome-body')).toBeTruthy();
    expect(start.classList.contains('btn--primary')).toBe(false);
    const guide = document.querySelector('.install-guide') as HTMLElement;
    const points = document.querySelector('.welcome-points') as HTMLElement;
    expect(guide.compareDocumentPosition(points) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

it('画面の覚え書きに、なくなった「メニューの開閉」は残さない', () => {
  window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ menuOpen: false, aiMode: 'off' }));
  open(demo());
  fireEvent.click(tile('家族と設定'));
  fireEvent.click(screen.getByLabelText(/おまかせ/));
  expect(JSON.parse(window.localStorage.getItem(UI_STORAGE_KEY) ?? '{}')).not.toHaveProperty('menuOpen');
});
