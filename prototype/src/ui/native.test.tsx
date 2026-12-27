// @vitest-environment jsdom
// スマホアプリ（target が 'native'。Android と iPhone）だけの画面：端末の機能（偽物）を使った共有・コピー・AI・画面を消さない、
// 端末の［戻る］、記録の移し方、通知（今日の夕食・買い物の日・料理のタイマー）。
// 端末の機能への窓口は src/device の test、通知の中身（いつ・どんな文で）は notices.test.ts、本物の端末の機能は mobile/ で確かめる。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { AppState } from '../engine';
import { addDays, createInitialState, handleUserText, recipesOfMeal, renderCardText, weekStartOf } from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import type { Device, DeviceNotice, DeviceRequest, NoticeKind, NoticePermission, NoticeTarget, ShareResult } from '../device';
import { setDevice } from '../device';
import { pressBack } from '../device/back';
import { App, NOTICE_ACCEPTED_TOAST, NOTICE_DECLINED_TOAST, SAVE_FAILED_TOAST_PWA } from './App';
import { TIMER_HINT } from './components/CookSheet';
import { MOVE_IN_TEXT } from './components/MoveIn';
import { NOTICE_CARD_TEXT, NOTICE_TEXT } from './components/Notices';
import { LIST_SHARE_FAILED_TOAST } from './components/ShoppingSheet';
import { NOTICE_DEFAULTS, TIMER_LEAD_MS, dailyNotices, noticeAt } from './notices';
import type { NoticePrefs } from './notices';
import { COOK_STORAGE_KEY, STORAGE_KEY, UI_STORAGE_KEY } from './storage';
import { NOTICE_DENIED_TOAST, NOTICE_WAIT_MS } from './useNotices';

const MON = '2026-11-09';
const TUE = '2026-11-10';
const MIN = 60_000;
/** 月曜の、日本時間の昼の12時。 */
const NOON = noticeAt(MON, '12:00');
let today = MON;
const todayFn = () => today;

const family = () => createInitialState(DEMO_ONBOARDING, defaultCatalog, MON);
const mealOf = (s: AppState, date: string) => s.meals.find((m) => m.date === date)!;

// ---------------------------------------------------------------------------
// 偽物の端末
// ---------------------------------------------------------------------------

let permission: NoticePermission;
/** スマホの確認の画面で、［許可］を押すか。 */
let allows: boolean;
let exact: boolean;
/** いま予約してある通知。 */
let booked: Record<NoticeKind, readonly DeviceNotice[]>;
let taps: ((t: NoticeTarget) => void)[];
let reply: (path: string, init: DeviceRequest) => { status: number; data: unknown };

const share = vi.fn(async (_title: string, _text: string): Promise<ShareResult> => 'shared');
const copy = vi.fn(async (_text: string) => undefined);
const keepAwake = vi.fn(async (_on: boolean) => true);
const vibrate = vi.fn();
const mirror = vi.fn((_key: string, _text: string | null) => undefined);
const request = vi.fn(async (path: string, init: DeviceRequest) => reply(path, init));
const ask = vi.fn(async (): Promise<NoticePermission> => {
  if (permission === 'prompt') permission = allows ? 'granted' : 'denied';
  return permission;
});
const replace = vi.fn(async (kind: NoticeKind, list: readonly DeviceNotice[]) => {
  booked[kind] = list;
});
const clear = vi.fn(async (_kind: NoticeKind) => undefined);
const askExact = vi.fn(async () => undefined);
const openSettings = vi.fn(async () => undefined);

function phone(platform: Device['platform'] = 'android'): Device {
  return {
    platform,
    version: '1.2.3',
    request,
    share,
    copy,
    keepAwake,
    vibrate,
    mirror,
    notices: {
      permission: async () => permission,
      ask,
      replace,
      clear,
      exact: async () => exact,
      askExact,
      openSettings,
      onTap: (handle) => {
        taps.push(handle);
        return () => {
          taps = taps.filter((h) => h !== handle);
        };
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 画面の操作
// ---------------------------------------------------------------------------

/** 端末の答え（Promise）と、そのあとの描き直しを済ませる。 */
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  });
}

/** 時間を進める（通知の予約は、少し待ってから、1日分ずつ計算する）。 */
async function pass(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function open(s: AppState | null, { prefs, hash = '' }: { prefs?: object; hash?: string } = {}) {
  if (s) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  if (s || prefs) window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ clock: 'calendar', aboutSeen: true, ...prefs }));
  window.location.hash = hash;
  const view = render(<App target="native" todayFn={todayFn} />);
  await settle();
  return view;
}

const saved = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as AppState | null;
const notePrefs = () => (JSON.parse(window.localStorage.getItem(UI_STORAGE_KEY) ?? '{}') as { notices?: NoticePrefs }).notices;
const toast = () => document.querySelector('.toast-region')?.textContent ?? '';
const menu = () => within(screen.getByRole('navigation', { name: 'メニュー' }));
const goTo = (name: string) => fireEvent.click(menu().getByRole('button', { name }));
const sheet = (id: string) => document.querySelector(`[data-sheet="${id}"]`) as HTMLElement | null;
const button = (name: string | RegExp, root: HTMLElement = document.body) => within(root).getByRole('button', { name });
const press = async (name: string | RegExp, root?: HTMLElement) => {
  fireEvent.click(button(name, root));
  await settle();
};
/** 端末の［戻る］。閉じる物があったかを返す。 */
async function back(): Promise<boolean> {
  let did = false;
  act(() => {
    did = pressBack();
  });
  await settle();
  return did;
}
const card = () => screen.queryByRole('region', { name: '通知の案内' });

/** アプリを閉じる（ほかのアプリへ）・戻る。 */
async function setVisible(visible: boolean): Promise<void> {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: visible ? 'visible' : 'hidden' });
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    for (let i = 0; i < 12; i++) await Promise.resolve();
  });
}

let play: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers({ now: NOON });
  window.localStorage.clear();
  window.location.hash = '';
  today = MON;
  permission = 'granted';
  allows = true;
  exact = true;
  booked = { daily: [], timer: [] };
  taps = [];
  reply = () => ({ status: 200, data: { ok: true, llm: false } });
  play = vi.fn(() => Promise.resolve());
  vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(play as unknown as () => Promise<void>);
  vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  setDevice(phone());
});

afterEach(() => {
  cleanup();
  setDevice(null);
  Reflect.deleteProperty(document, 'visibilityState');
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------

describe('はじめの画面', () => {
  it('ホーム画面への追加の案内も、通知の案内も出さない。何も保存しない', async () => {
    await open(null);
    expect(screen.getByRole('heading', { level: 1, name: 'きめとく' })).toBeTruthy();
    expect(document.body.textContent).not.toContain('ホーム画面に追加');
    expect(screen.queryByTestId('update-region')).toBeNull();
    expect(card()).toBeNull();
    await pass(NOTICE_WAIT_MS + 100);
    expect(booked.daily).toEqual([]);
    expect(saved()).toBeNull();
  });

  it('［戻る］：初回設定は1つずつ前の手順へ。はじめの手順なら、はじめの画面へ。はじめの画面では、アプリを下げてよい', async () => {
    await open(null);
    await press('自分の家族で始める');
    fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: 'あきこ' } });
    await press('できた');
    await press('次へ');
    await press('次へ');
    const title = () => document.querySelector('.ob-step-title')?.textContent;
    const third = title();
    await press('次へ');
    expect(title()).not.toBe(third);
    expect(await back()).toBe(true);
    expect(title()).toBe(third);
    expect(await back()).toBe(true);
    expect(await back()).toBe(true);
    expect(await back()).toBe(true);
    expect(screen.getByRole('heading', { level: 1, name: 'きめとく' })).toBeTruthy();
    expect(await back()).toBe(false);
  });

  it('ホーム画面の「きめとく」で書き出した文から、家族と記録を移せる', async () => {
    const before = handleUserText(family(), defaultCatalog, '鶏もも肉がある').state;
    await open(null);
    await press(MOVE_IN_TEXT.open);
    // 端末の［戻る］で閉じる。
    expect(await back()).toBe(true);
    expect(screen.queryByRole('heading', { name: MOVE_IN_TEXT.title })).toBeNull();
    await press(MOVE_IN_TEXT.open);
    await press('移す');
    expect(screen.getByRole('alert').textContent).toBe(MOVE_IN_TEXT.empty);
    const box = screen.getByLabelText('書き出した文') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'こんにちは' } });
    expect(screen.queryByRole('alert')).toBeNull();
    await press('移す');
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(box.value).toBe('こんにちは');
    fireEvent.change(box, { target: { value: JSON.stringify(before) } });
    await press('移す');
    expect(toast()).toContain('家族と記録を移しました。');
    expect(saved()?.household.members.map((m) => m.nickname)).toEqual(before.household.members.map((m) => m.nickname));
    expect(saved()?.meals).toEqual(before.meals);
    expect(saved()?.inventory).toEqual(before.inventory);
  });
});

describe('端末の機能', () => {
  it('保存した物は、端末の控えにも渡す。リセットしたら、控えも消す', async () => {
    await open(family());
    await pass(100);
    fireEvent.change(screen.getByLabelText('きめとくへの書き込み'), { target: { value: '鶏もも肉がある' } });
    await press('送る');
    await pass(100);
    const last = mirror.mock.calls.filter(([key]) => key === STORAGE_KEY).at(-1)!;
    expect(last[1]).toBe(window.localStorage.getItem(STORAGE_KEY));
    mirror.mockClear();
    goTo('家族と設定');
    await press('リセット');
    await press('本当にリセットする');
    for (const key of [STORAGE_KEY, UI_STORAGE_KEY, COOK_STORAGE_KEY]) expect(mirror.mock.calls.filter(([k]) => k === key).at(-1)).toEqual([key, null]);
  });

  it('保存できないとき：アプリの言い方で知らせる', async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(family()));
    window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ clock: 'calendar' }));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render(<App target="native" todayFn={todayFn} />);
    await settle();
    expect(toast()).toBe(SAVE_FAILED_TOAST_PWA);
  });

  it('AI の読み取りは、端末の機能でサーバーに頼む（fetch は使わない）。名前は送らない', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    try {
      reply = (_path, init) =>
        init.method === 'GET'
          ? { status: 200, data: { ok: true, llm: true } }
          : { status: 200, data: { commands: [{ type: 'absence', date: TUE, memberRef: 'member_2' }], source: 'llm' } };
      await open(family(), { prefs: { aiMode: 'always' } });
      expect(request.mock.calls[0]).toEqual(['./api/parse', expect.objectContaining({ method: 'GET' })]);
      fireEvent.change(screen.getByLabelText('きめとくへの書き込み'), { target: { value: 'パパはあした現場で遅くなりそうだって' } });
      await press('送る');
      await settle();
      const posts = request.mock.calls.filter(([, init]) => init.method === 'POST');
      expect(posts.map(([path]) => path)).toEqual(['./api/parse']);
      expect(JSON.stringify(posts[0][1].body)).toContain('現場で遅くなりそう');
      expect(JSON.stringify(posts[0][1].body)).not.toContain('パパ');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(saved()!.chat.at(-1)?.text).toMatch(/パパ/);
      expect(document.body.textContent).toContain('AIで読み取り');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('買い物リストは、LINE などへ、そのまま送れる。コピーも、端末の機能で', async () => {
    const s = family();
    await open(s);
    goTo('買い物リスト');
    const text = renderCardText(s, defaultCatalog, { kind: 'shopping', date: MON });
    await press('LINE などで送る');
    expect(share).toHaveBeenCalledWith(expect.stringMatching(/^11\/9.*の買い物$/), text);
    expect(toast()).not.toContain('送れませんでした');
    share.mockResolvedValueOnce('failed');
    await press('LINE などで送る');
    expect(toast()).toBe(LIST_SHARE_FAILED_TOAST);
    await press('テキストでコピー');
    expect(copy).toHaveBeenCalledWith(text);
    expect(toast()).toBe('買い物リストをコピーしました');
  });

  it('料理モードのあいだは、画面が消えないようにする', async () => {
    await open(family(), { hash: '#cook' });
    await press('作りはじめる');
    expect(keepAwake.mock.calls).toEqual([[true]]);
    expect(await back()).toBe(true);
    expect(keepAwake.mock.calls.at(-1)).toEqual([false]);
  });

  it('「きめとくについて」に、アプリの版を出す', async () => {
    await open(family());
    await press(/きめとくについて|使い方/, document.querySelector('.demo-bar') as HTMLElement);
    expect(document.querySelector('.about-overlay, .about-sheet, [role="dialog"]')?.textContent ?? document.body.textContent).toContain('きめとく 1.2.3');
  });
});

describe('端末の［戻る］', () => {
  it('開いている物を、手前から1つずつ閉じる。トークでは、アプリを下げてよい', async () => {
    await open(family());
    expect(await back()).toBe(false);
    goTo('今週の献立');
    fireEvent.click(within(sheet('week')!).getAllByRole('button', { name: '作り方を見る' })[0]);
    await settle();
    expect(document.querySelector('.cook')).toBeTruthy();
    expect(await back()).toBe(true);
    expect(document.querySelector('.cook')).toBeNull();
    expect(sheet('week')).toBeTruthy();
    expect(await back()).toBe(true);
    expect(sheet('week')).toBeNull();
    expect(await back()).toBe(false);
  });
});

describe('通知：はじめの1回だけ、受け取るかを聞く', () => {
  it('［受け取る］：スマホの確認の画面を出し、2週間先までを予約する', async () => {
    permission = 'prompt';
    const s = family();
    await open(s);
    expect(card()?.textContent).toContain(NOTICE_CARD_TEXT);
    await pass(NOTICE_WAIT_MS + 100);
    expect(booked.daily).toEqual([]);
    expect(ask).not.toHaveBeenCalled();
    button('受け取る').focus();
    await press('受け取る');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
    expect(toast()).toBe(NOTICE_ACCEPTED_TOAST);
    expect(document.activeElement).not.toBe(document.body);
    expect(notePrefs()).toEqual(NOTICE_DEFAULTS);
    await pass(NOTICE_WAIT_MS + 100);
    expect(booked.daily).toEqual(dailyNotices(saved()!, defaultCatalog, NOTICE_DEFAULTS, NOON));
    expect(booked.daily[0]).toMatchObject({ title: '今日の夕食', at: noticeAt(MON, '16:00') });
    // 同じ中身なら、頼み直さない。
    const times = replace.mock.calls.length;
    await pass(5 * MIN);
    expect(replace.mock.calls.length).toBe(times);
  });

  it('スマホの確認の画面で断ったら、ぜんぶ切る。もう聞かない', async () => {
    permission = 'prompt';
    allows = false;
    const view = await open(family());
    await press('受け取る');
    expect(card()).toBeNull();
    expect(toast()).toBe(NOTICE_DECLINED_TOAST);
    expect(notePrefs()).toMatchObject({ dinner: false, shopping: false, timer: false });
    await pass(NOTICE_WAIT_MS + 100);
    expect(booked.daily).toEqual([]);
    view.unmount();
    render(<App target="native" todayFn={todayFn} />);
    await settle();
    expect(card()).toBeNull();
  });

  it('［いらない］：確認の画面は出さない。料理のタイマーだけは、使うときに聞く', async () => {
    permission = 'prompt';
    await open(family());
    await press('いらない');
    expect(ask).not.toHaveBeenCalled();
    expect(card()).toBeNull();
    expect(toast()).toBe(NOTICE_DECLINED_TOAST);
    expect(notePrefs()).toMatchObject({ dinner: false, shopping: false, timer: true });
  });

  it('ほかの画面を開いているあいだと、もう決めた人には出さない', async () => {
    const view = await open(family());
    expect(card()).toBeTruthy();
    goTo('買い物リスト');
    expect(card()).toBeNull();
    expect(await back()).toBe(true);
    expect(card()).toBeTruthy();
    view.unmount();
    await open(family(), { prefs: { notices: { ...NOTICE_DEFAULTS, dinner: false, shopping: false } } });
    expect(card()).toBeNull();
  });

  it.each(['web', 'pwa'] as const)('ブラウザで動く版（%s）には、通知の案内も設定もない', async (target) => {
    setDevice(null);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(family()));
    window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ clock: 'calendar' }));
    render(<App target={target} todayFn={todayFn} />);
    await settle();
    expect(card()).toBeNull();
    goTo('家族と設定');
    expect(document.getElementById('push-title')).toBeNull();
    expect(within(screen.getByRole('navigation', { name: '設定の目次' })).queryByRole('button', { name: '通知' })).toBeNull();
    goTo('買い物リスト');
    expect(within(sheet('shopping')!).queryByRole('button', { name: 'LINE などで送る' })).toBeNull();
  });
});

describe('通知：今日の夕食と買い物の日', () => {
  const ON = { prefs: { notices: NOTICE_DEFAULTS } };

  it('献立を変えたら、予約し直す', async () => {
    await open(family(), ON);
    await pass(NOTICE_WAIT_MS + 100);
    const tomorrow = noticeAt(TUE, '16:00');
    const before = booked.daily.find((n) => n.at === tomorrow);
    expect(before).toBeTruthy();
    fireEvent.change(screen.getByLabelText('きめとくへの書き込み'), { target: { value: '明日はみんな外食' } });
    await press('送る');
    // 続けて変えているあいだは待ち、少したってから1回だけ頼む。
    const times = replace.mock.calls.length;
    await pass(NOTICE_WAIT_MS - 100);
    expect(replace.mock.calls.length).toBe(times);
    await pass(200);
    expect(replace.mock.calls.length).toBe(times + 1);
    expect(booked.daily.find((n) => n.at === tomorrow)).toBeUndefined();
  });

  it('待っているあいだにアプリを閉じても、変えた献立で予約してから閉じる', async () => {
    await open(family(), ON);
    await pass(NOTICE_WAIT_MS + 100);
    fireEvent.change(screen.getByLabelText('きめとくへの書き込み'), { target: { value: '明日はみんな外食' } });
    await press('送る');
    await setVisible(false);
    expect(booked.daily.length).toBeGreaterThan(0);
    expect(booked.daily.find((n) => n.at === noticeAt(TUE, '16:00'))).toBeUndefined();
  });

  it('スマホの設定で通知を切られたら、予約も消す。戻されたら、また予約する', async () => {
    await open(family(), ON);
    await pass(NOTICE_WAIT_MS + 100);
    expect(booked.daily.length).toBeGreaterThan(0);
    await setVisible(false);
    permission = 'denied';
    await setVisible(true);
    await pass(NOTICE_WAIT_MS + 100);
    expect(booked.daily).toEqual([]);
    await setVisible(false);
    permission = 'granted';
    await setVisible(true);
    await pass(NOTICE_WAIT_MS + 100);
    expect(booked.daily.length).toBeGreaterThan(0);
  });

  it('記録をリセットしたら、予約も消して、はじめの状態に戻す', async () => {
    await open(family(), ON);
    await pass(NOTICE_WAIT_MS + 100);
    goTo('家族と設定');
    await press('リセット');
    await press('本当にリセットする');
    await pass(NOTICE_WAIT_MS + 100);
    expect(booked.daily).toEqual([]);
    expect(notePrefs()).toBeUndefined();
  });

  it('押すと、その日の献立・買い物リストを開く。はじめの画面では、何もしない', async () => {
    const view = await open(family(), ON);
    const tap = async (t: NoticeTarget) => {
      act(() => taps.forEach((h) => h(t)));
      await settle();
    };
    await tap({ open: 'dinner', date: TUE });
    expect(sheet('week')?.querySelector(`[data-date="${TUE}"]`)).toBeTruthy();
    const list = family().shopping.find((l) => l.date > MON)!;
    await tap({ open: 'shopping', date: list.date });
    expect(sheet('shopping')).toBeTruthy();
    expect(within(sheet('shopping')!).getByRole('group', { name: '買い物の日' }).querySelector('[aria-pressed="true"]')?.textContent).toContain(
      `${Number(list.date.slice(5, 7))}/${Number(list.date.slice(8))}`,
    );
    // 次の週の献立も開ける。
    const next = weekStartOf(addDays(MON, 8));
    await tap({ open: 'dinner', date: next });
    expect(sheet('week')).toBeTruthy();
    view.unmount();
    expect(taps).toEqual([]);
    window.localStorage.clear();
    await open(null);
    await tap({ open: 'dinner', date: MON });
    expect(screen.getByRole('heading', { level: 1, name: 'きめとく' })).toBeTruthy();
  });
});

describe('通知：家族と設定', () => {
  const block = () => document.getElementById('push-title')?.closest('section') as HTMLElement;
  const box = (name: RegExp) => within(block()).getByRole('checkbox', { name }) as HTMLInputElement;
  const toggle = async (name: RegExp) => {
    fireEvent.click(box(name));
    await settle();
  };

  it('3つを別々に入れ・切りできて、時刻も変えられる', async () => {
    await open(family(), { prefs: { notices: NOTICE_DEFAULTS } });
    goTo('家族と設定');
    expect(within(screen.getByRole('navigation', { name: '設定の目次' })).getByRole('button', { name: '通知' })).toBeTruthy();
    expect([box(/今日の夕食/), box(/買い物の日/), box(/料理のタイマー/)].map((b) => b.checked)).toEqual([true, true, true]);
    const time = within(block()).getByLabelText('今日の夕食を知らせる時刻') as HTMLInputElement;
    expect(time.value).toBe('16:00');
    fireEvent.change(time, { target: { value: '17:30' } });
    // 空にした途中では、前の時刻のまま。
    fireEvent.change(time, { target: { value: '' } });
    fireEvent.blur(time);
    expect(time.value).toBe('17:30');
    await toggle(/買い物の日/);
    expect(within(block()).queryByLabelText('買い物の日を知らせる時刻')).toBeNull();
    await pass(NOTICE_WAIT_MS + 100);
    expect(notePrefs()).toEqual({ ...NOTICE_DEFAULTS, dinnerAt: '17:30', shopping: false });
    expect(booked.daily[0].at).toBe(noticeAt(MON, '17:30'));
    expect(booked.daily.some((n) => n.title.includes('買い物'))).toBe(false);
  });

  it('まだ許可を聞いていなければ、入れたときに聞く', async () => {
    permission = 'prompt';
    await open(family(), { prefs: { notices: { ...NOTICE_DEFAULTS, dinner: false, shopping: false } } });
    goTo('家族と設定');
    expect([box(/今日の夕食/), box(/買い物の日/), box(/料理のタイマー/)].map((b) => b.checked)).toEqual([false, false, false]);
    await toggle(/今日の夕食/);
    expect(ask).toHaveBeenCalledTimes(1);
    // 許可が出たので、［いらない］と答えていなかった料理のタイマーも、使えるようになる。
    expect([box(/今日の夕食/), box(/買い物の日/), box(/料理のタイマー/)].map((b) => b.checked)).toEqual([true, false, true]);
  });

  it('スマホの設定で止めてあれば、そう言い、設定を開くボタンを出す。入れようとしたら、わけを知らせる', async () => {
    permission = 'denied';
    await open(family(), { prefs: { notices: NOTICE_DEFAULTS } });
    goTo('家族と設定');
    expect(within(block()).getByRole('note').textContent).toContain(NOTICE_TEXT.denied);
    expect(box(/今日の夕食/).checked).toBe(false);
    await toggle(/今日の夕食/);
    expect(box(/今日の夕食/).checked).toBe(false);
    expect(toast()).toBe(NOTICE_DENIED_TOAST);
    await press('スマホの設定を開く', block());
    expect(openSettings).toHaveBeenCalledTimes(1);
    // 許可して戻ってきたら、前の設定のまま使える。
    permission = 'granted';
    await setVisible(true);
    expect(within(block()).queryByRole('note')).toBeNull();
    expect(box(/今日の夕食/).checked).toBe(true);
  });

  it('時間どおりに出せないスマホ（Android）では、料理のタイマーの下に、直し方を出す', async () => {
    exact = false;
    await open(family(), { prefs: { notices: NOTICE_DEFAULTS } });
    goTo('家族と設定');
    expect(within(block()).getByRole('note').textContent).toContain(NOTICE_TEXT.late);
    await press('スマホの設定を開く', block());
    expect(askExact).toHaveBeenCalledTimes(1);
    exact = true;
    await setVisible(true);
    expect(within(block()).queryByRole('note')).toBeNull();
  });

  it('有料版は、解凍も知らせると書く', async () => {
    const s = family();
    await open({ ...s, household: { ...s.household, settings: { ...s.household.settings, plan: 'paid' } } }, { prefs: { notices: NOTICE_DEFAULTS } });
    goTo('家族と設定');
    expect(block().textContent).toContain(NOTICE_TEXT.dinnerPaid);
  });
});

describe('通知：料理のタイマー', () => {
  const cook = () => document.querySelector('.cook') as HTMLElement;
  const clock = () => cook().querySelector('.cook-clock')?.textContent;
  const hint = () => cook().querySelector('.hint')?.textContent;

  /** 月曜の主菜の、はじめて時間の出てくる手順を開く。 */
  async function atTimer(notices: NoticePrefs | null = NOTICE_DEFAULTS) {
    const s = family();
    const [main] = recipesOfMeal(s, defaultCatalog, mealOf(s, MON));
    const step = main.steps.findIndex((x) => x.minutes);
    await open(s, { hash: '#cook', prefs: notices ? { notices } : {} });
    await press('作りはじめる');
    for (let i = 0; i < step; i++) await press('次へ');
    return { main, step, ms: main.steps[step].minutes! * MIN };
  }

  it('［はかる］を押したときに予約し、のばしたら直し、止めたら消す', async () => {
    const { main, step, ms } = await atTimer();
    await press('はかる');
    expect(hint()).toBe(TIMER_HINT.on);
    expect(booked.timer).toEqual([
      expect.objectContaining({ at: NOON + ms, title: '時間です', kind: 'timer', target: { open: 'timer', date: MON, dishId: main.dishId, step } }),
    ]);
    await press('＋1分');
    expect(booked.timer.map((n) => n.at)).toEqual([NOON + ms + MIN]);
    await press('止める');
    expect(booked.timer).toEqual([]);
  });

  it('アプリを開いているあいだは、時間の少し前に通知を取り消し、アプリの音と振動で知らせる', async () => {
    const { ms } = await atTimer();
    await press('はかる');
    const quietPlays = play.mock.calls.length;
    await pass(ms - TIMER_LEAD_MS - 100);
    expect(booked.timer).toHaveLength(1);
    await pass(200);
    expect(booked.timer).toEqual([]);
    expect(play.mock.calls.length).toBe(quietPlays);
    await pass(TIMER_LEAD_MS);
    expect(clock()).toBe('時間です');
    expect(play.mock.calls.length).toBeGreaterThan(quietPlays);
    expect(vibrate).toHaveBeenCalled();
  });

  it('アプリを閉じているあいだは、通知に任せる。戻ってきたら通知を片づけ、もう鳴らさない', async () => {
    const { ms } = await atTimer();
    await press('はかる');
    const plays = play.mock.calls.length;
    await pass(MIN);
    await setVisible(false);
    const times = replace.mock.calls.filter(([kind]) => kind === 'timer').length;
    await pass(ms + MIN);
    // 閉じているあいだに、予約を取り消さない（遅れて出る通知を、消してしまわないように）。
    expect(replace.mock.calls.filter(([kind]) => kind === 'timer').length).toBe(times);
    expect(booked.timer).toHaveLength(1);
    expect(play.mock.calls.length).toBe(plays);
    clear.mockClear();
    await setVisible(true);
    expect(clear).toHaveBeenCalledWith('timer');
    await pass(1000);
    expect(clock()).toBe('時間です');
    expect(play.mock.calls.length).toBe(plays);
  });

  it('時間の直前に閉じても、取り消した通知を予約し直す', async () => {
    const { ms } = await atTimer();
    await press('はかる');
    await pass(ms - 1000);
    expect(booked.timer).toEqual([]);
    await setVisible(false);
    expect(booked.timer.map((n) => n.at)).toEqual([NOON + ms]);
  });

  it('時間どおりに出せないスマホでは、閉じていてもアプリの音も鳴らしてみる。遅れることがあると書く', async () => {
    exact = false;
    const { ms } = await atTimer();
    await press('はかる');
    expect(hint()).toBe(TIMER_HINT.late);
    const plays = play.mock.calls.length;
    await setVisible(false);
    expect(booked.timer).toHaveLength(1);
    await pass(ms + 100);
    expect(play.mock.calls.length).toBeGreaterThan(plays);
  });

  it('時間どおりに出せないスマホでは、その場からスマホの設定を開ける。許して戻ったら、動いているタイマーを頼み直す', async () => {
    exact = false;
    await atTimer();
    expect(within(cook()).queryByRole('button', { name: '時間どおりに知らせる設定を開く' })).toBeNull();
    await press('はかる');
    await press('時間どおりに知らせる設定を開く');
    expect(askExact).toHaveBeenCalledTimes(1);
    await setVisible(false);
    const before = booked.timer;
    const times = () => replace.mock.calls.filter(([kind]) => kind === 'timer').length;
    const sent = times();
    exact = true;
    await setVisible(true);
    expect(hint()).toBe(TIMER_HINT.on);
    expect(within(cook()).queryByRole('button', { name: '時間どおりに知らせる設定を開く' })).toBeNull();
    expect(times()).toBe(sent + 1);
    expect(booked.timer).toEqual(before);
  });

  it('はじめて［はかる］を押したときに、通知を出してよいかを聞く（1回だけ）。断ったら、開いているあいだだけ知らせる', async () => {
    permission = 'prompt';
    allows = false;
    await atTimer(null);
    await press('はかる');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(hint()).toBe(TIMER_HINT.app);
    expect(booked.timer).toEqual([]);
    await press('止める');
    await press('はかる');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('はじめて［はかる］を押したときに許可したら、そのタイマーから通知で知らせる。夕食と買い物の日は、別に聞く', async () => {
    permission = 'prompt';
    const { ms } = await atTimer(null);
    await press('はかる');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(hint()).toBe(TIMER_HINT.on);
    expect(booked.timer.map((n) => n.at)).toEqual([NOON + ms]);
    expect(await back()).toBe(true);
    expect(card()).toBeTruthy();
    await pass(NOTICE_WAIT_MS + 100);
    expect(booked.daily).toEqual([]);
  });

  it('料理のタイマーの通知を切ってあれば、予約も、許可を聞くこともしない', async () => {
    permission = 'prompt';
    await atTimer({ ...NOTICE_DEFAULTS, timer: false });
    await press('はかる');
    expect(ask).not.toHaveBeenCalled();
    expect(booked.timer).toEqual([]);
    expect(hint()).toBe(TIMER_HINT.app);
  });

  it('押すと、タイマーを動かした手順に戻る', async () => {
    const { main, step } = await atTimer();
    await press('はかる');
    const target = booked.timer[0].target;
    expect(await back()).toBe(true);
    expect(cook()).toBeNull();
    act(() => taps.forEach((h) => h(target)));
    await settle();
    expect(cook().querySelector('.cook-text')?.textContent).toBe(main.steps[step].text);
  });
});
