// @vitest-environment jsdom
// Mac アプリ（mac/）だけの画面：広い窓では、トークを左に、ほかの画面を右に並べる。文も、Mac の言い方にする。
// 端末に入れるアプリに共通の画面は native.test.tsx、本物の Mac の機能は mac/ で確かめる。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { AppState } from '../engine';
import { createInitialState } from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import type { Device, NoticePermission, ShareResult } from '../device';
import { setDevice } from '../device';
import { pressBack } from '../device/back';
import { App, NOTICE_ACCEPTED_TOAST, NOTICE_DECLINED_TOAST, WIDE_QUERY } from './App';
import { ABOUT_TEXT } from './components/AboutPanel';
import { MOVE_IN_TEXT } from './components/MoveIn';
import { NOTICE_TEXT } from './components/Notices';
import { STORAGE_KEY, UI_STORAGE_KEY } from './storage';
import { NOTICE_DENIED_TOAST } from './useNotices';

const MON = '2026-11-09';
const family = () => createInitialState(DEMO_ONBOARDING, defaultCatalog, MON);

let permission: NoticePermission;
/** Mac の問いの答え（ふつうは、すぐに permission が返る）。 */
let ask: () => Promise<NoticePermission>;
const openSettings = vi.fn(async () => undefined);
const share = vi.fn(async (_title: string, _text: string): Promise<ShareResult> => 'shared');

function fakeDevice(platform: Device['platform']): Device {
  return {
    platform,
    version: '1.0.0',
    request: async () => ({ status: 200, data: { ok: true, llm: false } }),
    share,
    copy: async () => undefined,
    keepAwake: async () => true,
    vibrate: () => undefined,
    mirror: () => undefined,
    notices: {
      permission: async () => permission,
      ask: () => ask(),
      replace: async () => undefined,
      clear: async () => undefined,
      exact: async () => true,
      askExact: async () => undefined,
      openSettings,
      onTap: () => () => undefined,
    },
  };
}

/** 窓の広さの偽物（jsdom にはない）。返した関数で、広さを変える。 */
function windowWidth(wide: boolean): (wide: boolean) => void {
  let matches = wide;
  const listeners = new Set<() => void>();
  const query = {
    media: WIDE_QUERY,
    get matches() {
      return matches;
    },
    addEventListener: (_: string, run: () => void) => listeners.add(run),
    removeEventListener: (_: string, run: () => void) => listeners.delete(run),
  };
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: () => query });
  return (next) => {
    matches = next;
    act(() => listeners.forEach((run) => run()));
  };
}

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  });
}

async function open(s: AppState | null, hash = ''): Promise<void> {
  if (s) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ clock: 'calendar', aboutSeen: true }));
  }
  window.location.hash = hash;
  render(<App target="native" todayFn={() => MON} />);
  await settle();
}

const shell = () => document.querySelector('.shell') as HTMLElement;
const sheet = (id: string) => document.querySelector(`[data-sheet="${id}"]`);
const talk = () => document.querySelector('.talk-layer') as HTMLElement;
const menu = () => within(screen.getByRole('navigation', { name: 'メニュー' }));
const tiles = () => menu().getAllByRole('button').map((b) => b.textContent);
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle();
};
const goTo = async (name: string) => {
  fireEvent.click(menu().getByRole('button', { name }));
  await settle();
};
const back = async (): Promise<boolean> => {
  let did = false;
  act(() => {
    did = pressBack();
  });
  await settle();
  return did;
};

let scrolled: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  permission = 'granted';
  ask = async () => permission;
  scrolled = vi.fn();
  window.HTMLElement.prototype.scrollTo = scrolled as unknown as HTMLElement['scrollTo'];
  setDevice(fakeDevice('mac'));
});

afterEach(() => {
  cleanup();
  setDevice(null);
  Reflect.deleteProperty(window, 'matchMedia');
  Reflect.deleteProperty(window.HTMLElement.prototype, 'scrollTo');
  vi.clearAllMocks();
});

describe('広い窓', () => {
  it('トークの横に、今週の献立を並べる。メニューに［トーク］はなく、どちらもすぐに使える', async () => {
    windowWidth(true);
    await open(family());
    expect(shell().dataset.split).toBe('on');
    expect(sheet('week')).not.toBeNull();
    expect(talk().hasAttribute('inert')).toBe(false);
    expect(tiles()).not.toContain('トーク');
    expect(menu().getByRole('button', { name: '今週の献立' }).getAttribute('aria-current')).toBe('page');
    // 使い方の案内は、左に出しておかない（［?］で開く）。
    expect(document.querySelector('.about-col')).toBeNull();
  });

  it('買い物リストを開いたまま、トークに書ける。戻ると今週の献立で、その先は、閉じる物がない', async () => {
    windowWidth(true);
    await open(family());
    await goTo('買い物リスト');
    expect(sheet('shopping')).not.toBeNull();
    expect(sheet('week')).toBeNull();
    fireEvent.change(screen.getByLabelText('きめとくへの書き込み'), { target: { value: '明日は外食' } });
    await press('送る');
    expect(talk().textContent).toContain('明日は外食');
    expect(sheet('shopping')).not.toBeNull();
    expect(await back()).toBe(true);
    expect(sheet('week')).not.toBeNull();
    expect(await back()).toBe(false);
  });

  it('Esc でも、今週の献立に戻る', async () => {
    windowWidth(true);
    await open(family(), 'household');
    expect(sheet('household')).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await settle();
    expect(sheet('week')).not.toBeNull();
  });

  it('トークの上の「次の夕食」を押すたびに、横の献立を、その日まで送る', async () => {
    windowWidth(true);
    await open(family());
    const meal = document.querySelector('.strip-meal') as HTMLElement;
    scrolled.mockClear();
    fireEvent.click(meal);
    await settle();
    expect(scrolled).toHaveBeenCalledTimes(1);
    fireEvent.click(meal);
    await settle();
    expect(scrolled).toHaveBeenCalledTimes(2);
  });

  it('［?］で、使い方を重ねて開く。文は Mac の言い方', async () => {
    windowWidth(true);
    await open(family());
    await press('きめとくについて');
    const about = within(screen.getByRole('dialog', { name: /きめとく/ }));
    expect(about.getByText(ABOUT_TEXT.scope.mac)).toBeTruthy();
    expect(await back()).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('通知の案内は、横に今週の献立を出したままで聞く', async () => {
    windowWidth(true);
    permission = 'prompt';
    await open(family());
    const card = screen.getByRole('region', { name: '通知の案内' });
    expect(card.textContent).toContain('Mac の通知で');
    expect(card.textContent).not.toContain('スマホ');
  });

  it('はじめの画面と初回設定は、並べない', async () => {
    windowWidth(true);
    await open(null);
    expect(shell().dataset.split).toBeUndefined();
    await press('自分の家族で始める');
    expect(shell().dataset.split).toBeUndefined();
    expect(sheet('week')).toBeNull();
  });
});

describe('窓の広さが変わったとき', () => {
  it('開いている画面のまま、並べたり、重ねたりする', async () => {
    const width = windowWidth(false);
    await open(family(), 'shopping');
    expect(shell().dataset.split).toBeUndefined();
    expect(talk().hasAttribute('inert')).toBe(true);
    expect(tiles()).toContain('トーク');
    width(true);
    await settle();
    expect(sheet('shopping')).not.toBeNull();
    expect(talk().hasAttribute('inert')).toBe(false);
    expect(tiles()).not.toContain('トーク');
    width(false);
    await settle();
    expect(sheet('shopping')).not.toBeNull();
    expect(talk().hasAttribute('inert')).toBe(true);
  });

  it('細い窓は、スマホと同じ：何も開いていなければ、トークだけ', async () => {
    windowWidth(false);
    await open(family());
    expect(document.querySelector('[data-sheet]')).toBeNull();
    expect(menu().getByRole('button', { name: 'トーク' }).getAttribute('aria-current')).toBe('page');
  });
});

describe('Mac の言い方', () => {
  it('買い物リストは「メールなどで送る」。Mac の共有の画面に渡す', async () => {
    windowWidth(true);
    await open(family(), 'shopping');
    expect(screen.queryByRole('button', { name: 'LINE などで送る' })).toBeNull();
    await press('メールなどで送る');
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0]![1]).toContain('・');
  });

  it('通知の設定：Mac の設定を開く。Mac を開いているあいだだけ知らせることも書く', async () => {
    windowWidth(true);
    permission = 'denied';
    await open(family(), 'household');
    expect(screen.getByRole('button', { name: 'Mac の設定を開く' })).toBeTruthy();
    expect(screen.getByText(NOTICE_TEXT.noteMac)).toBeTruthy();
    expect(document.querySelector('[data-sheet="household"]')!.textContent).not.toContain('スマホ');
  });

  it('記録の移し方は、スマホなどから持ってくる手順', async () => {
    windowWidth(true);
    await open(null);
    fireEvent.click(screen.getByText(MOVE_IN_TEXT.openMac));
    expect(screen.getByText(MOVE_IN_TEXT.sendMac)).toBeTruthy();
  });
});

describe('Mac の、通知を出してよいかの問い（画面の右上に小さく出るだけなので、見のがすことがある）', () => {
  /** 答えを、あとから決める。 */
  function answerLater(): (p: NoticePermission) => Promise<void> {
    let answer: (p: NoticePermission) => void = () => undefined;
    permission = 'prompt';
    ask = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    return async (p) => {
      permission = p;
      answer(p);
      await settle();
    };
  }
  const card = () => screen.queryByRole('region', { name: '通知の案内' });

  it('［受け取る］：どこで答えるかを伝える。答えたら、案内は消える', async () => {
    const answer = answerLater();
    await open(family());
    await press('受け取る');
    expect(card()!.textContent).toContain(NOTICE_TEXT.waitingMac);
    expect(screen.queryByRole('button', { name: '受け取る' })).toBeNull();
    await press('Mac の設定を開く');
    expect(openSettings).toHaveBeenCalledTimes(1);
    await answer('granted');
    expect(card()).toBeNull();
    expect(screen.getByText(NOTICE_ACCEPTED_TOAST)).toBeTruthy();
  });

  it('答える前でも［いらない］でやめられる。あとから許可が来ても、勝手に入れない', async () => {
    const answer = answerLater();
    await open(family(), 'household');
    fireEvent.click(menu().getByRole('button', { name: 'トーク' }));
    await settle();
    await press('受け取る');
    await press('いらない');
    expect(card()).toBeNull();
    expect(screen.getByText(NOTICE_DECLINED_TOAST)).toBeTruthy();
    await answer('granted');
    expect(screen.queryByText(NOTICE_ACCEPTED_TOAST)).toBeNull();
    await goTo('家族と設定');
    expect((screen.getByRole('checkbox', { name: /今日の夕食/ }) as HTMLInputElement).checked).toBe(false);
  });

  it('「家族と設定」で入れたときも、どこで答えるかを伝える', async () => {
    const answer = answerLater();
    await open(family(), 'household');
    expect(screen.queryByText(NOTICE_TEXT.waitingMac)).toBeNull();
    const dinner = screen.getByRole('checkbox', { name: /今日の夕食/ }) as HTMLInputElement;
    fireEvent.click(dinner);
    await settle();
    expect(screen.getByText(NOTICE_TEXT.waitingMac)).toBeTruthy();
    expect(dinner.checked).toBe(false);
    await answer('granted');
    expect(screen.queryByText(NOTICE_TEXT.waitingMac)).toBeNull();
    expect(dinner.checked).toBe(true);
  });

  it('Mac の設定で許可を変えて、窓に戻ったら、確かめ直す（窓は見えたままなので、裏に回った合図は来ない）', async () => {
    permission = 'denied';
    await open(family(), 'household');
    expect(screen.getByRole('button', { name: 'Mac の設定を開く' })).toBeTruthy();
    permission = 'granted';
    fireEvent.focus(window);
    await settle();
    expect(screen.queryByRole('button', { name: 'Mac の設定を開く' })).toBeNull();
  });
});

describe('スマホアプリの広い画面（横向きのタブレットなど）', () => {
  it('これまでどおり、案内が左に出て、画面は横に並べない', async () => {
    setDevice(fakeDevice('android'));
    windowWidth(true);
    await open(family());
    expect(shell().dataset.split).toBeUndefined();
    expect(document.querySelector('.about-col')).not.toBeNull();
    expect(document.querySelector('[data-sheet]')).toBeNull();
    expect(tiles()).toContain('トーク');
  });
});

it('「断られています」の知らせに、「スマホ」を残さない', () => {
  // App は、この文を forDevice に通して出す（device.test.tsx）。元の文が変わったら、ここで気づく。
  expect(NOTICE_DENIED_TOAST).toContain('スマホ');
});
