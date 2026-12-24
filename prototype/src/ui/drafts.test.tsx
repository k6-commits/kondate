// @vitest-environment jsdom
// 書きかけの受け渡し（claude.ai で公開し直したとき）。window.claude.hot の偽物で、前の版の書きかけを受け取って始める・
// いまの書きかけを渡す、を確かめる。window.claude がない版（ホーム画面・開発用）では、何も変わらないこと。
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AppState } from '../engine';
import { createInitialState } from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import { App } from './App';
import { startWithDrafts } from './drafts';
import { STORAGE_KEY } from './storage';

const MONDAY = '2026-11-09';
const todayFn = () => MONDAY;

type Snapshot = { v: number; drafts: Record<string, unknown> };

/** claude.ai の中の偽物。ready を呼ぶと、前の版の書きかけを渡して画面を始める。use は AI の読み取りの窓口（ふつうは使えない）。 */
function fakeHot(over: Record<string, unknown> = {}, use: (name: string) => Promise<unknown> = async () => null) {
  let current: (() => unknown) | null = null;
  let start: ((data: unknown) => void) | null = null;
  const hot = {
    data: {},
    snapshot: (fn: () => unknown) => {
      current = fn;
    },
    ready: (fn: (data: unknown) => void) => {
      start = fn;
    },
    ...over,
  };
  Object.defineProperty(window, 'claude', { configurable: true, value: { hot, use } });
  return {
    /** 渡されるのは、JSON にできる値だけ。 */
    take: () => JSON.parse(JSON.stringify(current?.() ?? null)) as Snapshot,
    ready: (data: unknown = {}) => start?.(data),
  };
}

const mount = () => render(<App todayFn={todayFn} />);

/** claude.ai の中で始める（前の版の書きかけを受け取る）。 */
function begin(data: unknown = {}) {
  const host = fakeHot();
  startWithDrafts(mount);
  host.ready(data);
  return host;
}

/** 新しい版に切り替わる：いまの書きかけを受け取り、画面を作り直す（保存した記録はそのまま）。 */
function swap(host: { take: () => Snapshot }, change: (s: Snapshot) => unknown = (s) => s) {
  const data = change(host.take());
  cleanup();
  return begin(data);
}

const composer = () => screen.getByLabelText<HTMLInputElement>('きめとくへの書き込み');
const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const heading = () => document.querySelector('.ob-step-title')?.textContent;

function openAt(hash: string, s: AppState = createInitialState(DEMO_ONBOARDING, defaultCatalog, MONDAY)) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  window.location.hash = hash;
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, 'claude');
  vi.useRealTimers();
});

describe('始める合図（startWithDrafts）', () => {
  it('window.claude がなければ、すぐに1回だけ始める', () => {
    const start = vi.fn();
    startWithDrafts(start);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['hot がない', {}],
    ['hot が null', { hot: null }],
  ])('%s ときも、すぐに始める', (_, claude) => {
    Object.defineProperty(window, 'claude', { configurable: true, value: claude });
    const start = vi.fn();
    startWithDrafts(start);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('claude.ai の中では、合図を待って1回だけ始める', () => {
    vi.useFakeTimers();
    const host = fakeHot();
    const start = vi.fn();
    startWithDrafts(start);
    expect(start).not.toHaveBeenCalled();
    host.ready();
    host.ready();
    vi.advanceTimersByTime(60_000);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('合図が来なくても、少し待って始める（あとから来た合図では、始め直さない）', () => {
    vi.useFakeTimers();
    const host = fakeHot();
    const start = vi.fn();
    startWithDrafts(start);
    vi.advanceTimersByTime(3000);
    expect(start).toHaveBeenCalledTimes(1);
    host.ready({ v: 1, drafts: { talk: '遅れて来た' } });
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('ready がなければ data を使い、ready が例外を投げても始める', () => {
    fakeHot({ ready: undefined, data: { v: 1, drafts: { talk: '鶏むねが' } } });
    startWithDrafts(mount);
    expect(composer().value).toBe('鶏むねが');
    cleanup();

    const start = vi.fn();
    fakeHot({
      ready: () => {
        throw new Error('使えません');
      },
    });
    startWithDrafts(start);
    expect(start).toHaveBeenCalledTimes(1);
  });
});

describe('トークの書きかけ', () => {
  it('まだ送っていない文が、新しい版の入力欄に戻る。送ったら残らない', () => {
    openAt('');
    let host = begin();
    expect(composer().value).toBe('');
    type(composer(), '金曜はカレーがい');
    host = swap(host);
    expect(composer().value).toBe('金曜はカレーがい');

    type(composer(), '今日は無理');
    press('送る');
    expect(composer().value).toBe('');
    swap(host);
    expect(composer().value).toBe('');
  });

  it('AI の読み取り中（まだトークに載っていないとき）に切り替わったら、送った文を入力欄に戻す', async () => {
    openAt('');
    const never = Object.assign(vi.fn(), { json: vi.fn(() => new Promise(() => {})) });
    const host = fakeHot({}, async () => never);
    startWithDrafts(mount);
    host.ready();
    await waitFor(() => expect(document.querySelector('.composer')?.getAttribute('data-ai-status')).toBe('claude'));
    type(composer(), 'ふわふわのやつ');
    press('送る');
    await screen.findByRole('button', { name: '読み取り中…' });
    expect(composer().value).toBe('');
    swap(host);
    expect(composer().value).toBe('ふわふわのやつ');
  });

  it('形が違う書きかけは使わない', () => {
    openAt('');
    for (const data of [null, 'x', [], { v: 1 }, { v: 1, drafts: [] }, { v: 2, drafts: { talk: '次の形' } }, { v: 1, drafts: { talk: { a: 1 } } }]) {
      begin(data);
      expect(composer().value).toBe('');
      cleanup();
    }
  });

  it('window.claude がなければ、入力は前と同じに働く', () => {
    openAt('');
    mount();
    type(composer(), '今日は無理');
    press('送る');
    expect(composer().value).toBe('');
    expect(screen.getByRole('log', { name: 'トーク' }).textContent).toContain('今日は無理');
  });
});

describe('初回設定の書きかけ', () => {
  it('途中まで入れた家族と設定が、同じ手順で戻る。そのまま始められる', () => {
    openAt('#start');
    let host = begin();
    type(screen.getByLabelText('ニックネーム'), 'はは');
    type(screen.getByLabelText('食材で除外する'), 'しいた');
    host = swap(host);
    expect(screen.getByLabelText<HTMLInputElement>('ニックネーム').value).toBe('はは');
    expect(screen.getByLabelText<HTMLInputElement>('食材で除外する').value).toBe('しいた');

    press('できた');
    press('家族を加える');
    type(screen.getByLabelText('ニックネーム'), 'ちち');
    press('できた');
    press('次へ');
    fireEvent.click(screen.getByRole('radio', { name: /夕食＋お弁当/ }));
    host = swap(host);
    expect(heading()).toContain('②');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /夕食＋お弁当/ }).checked).toBe(true);

    press('次へ');
    type(screen.getByLabelText('料理の名前で探す'), 'おばあちゃんの煮しめ');
    press(/を追加（マスタにない料理）/);
    type(screen.getByLabelText('料理の名前で探す'), '生姜');
    host = swap(host);
    expect(heading()).toContain('③');
    expect(screen.getByLabelText<HTMLInputElement>('料理の名前で探す').value).toBe('生姜');
    press('次へ');
    fireEvent.click(screen.getByRole('radio', { name: /有料/ }));
    press('次へ');
    host = swap(host);
    expect(heading()).toBe('この内容で始めます');
    press('この内容で始める');

    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as AppState;
    expect(saved.household.members.map((m) => m.nickname)).toEqual(['はは', 'ちち']);
    expect(saved.household.settings).toMatchObject({ plan: 'paid', meals: 'dinner_bento' });
    expect(saved.household.customDishes.map((d) => d.name)).toEqual(['おばあちゃんの煮しめ']);
    // 始めたら、設定の書きかけは残らない。
    expect(Object.keys(host.take().drafts)).toEqual(['talk']);
  });

  const good = () => {
    openAt('#start');
    const host = begin();
    type(screen.getByLabelText('ニックネーム'), 'はは');
    const data = host.take();
    cleanup();
    return data;
  };

  it.each<[string, (start: Record<string, unknown>) => void]>([
    ['手順が範囲の外', (d) => (d.step = 9)],
    ['家族が配列でない', (d) => (d.members = 'はは')],
    ['年齢が知らない値', (d) => ((d.members as Record<string, unknown>[])[0].ageBand = 'robot')],
    ['除外の形が違う', (d) => ((d.members as Record<string, unknown>[])[0].exclusions = [{ type: 'allergen' }])],
    ['辛さがない', (d) => delete d.spice],
    ['国の料理が知らない値', (d) => (d.cuisines = { wa: 'daily' })],
    ['曜日が範囲の外', (d) => (d.shoppingWeekdays = [0, 7])],
    ['プランが知らない値', (d) => (d.plan = 'gold')],
  ])('%s なら、使わずにはじめから出す', (_, spoil) => {
    const data = good();
    expect((data.drafts.start as { members: { nickname: string }[] }).members[0].nickname).toBe('はは');
    spoil(data.drafts.start as Record<string, unknown>);
    begin(data);
    expect(heading()).toContain('①');
    expect(screen.getByLabelText<HTMLInputElement>('ニックネーム').value).toBe('');
  });

  it('新しい版でなくなった料理は、定番から外す', () => {
    const data = good();
    const dish = defaultCatalog.dishes.find((d) => d.role === 'main')!;
    Object.assign(data.drafts.start as Record<string, unknown>, { step: 2, editing: null, favoriteDishIds: [dish.id, 'dish_gone'] });
    const host = begin(data);
    expect((host.take().drafts.start as { favoriteDishIds: string[] }).favoriteDishIds).toEqual([dish.id]);
  });
});

describe('家族と設定の書きかけ', () => {
  const card = () => document.querySelector('.member-card.is-editing') as HTMLElement;

  it('直しかけの家族と、貼り付けた読み込みの文が戻る。やめたら残らない', () => {
    openAt('#household');
    let host = begin();
    fireEvent.click(screen.getAllByRole('button', { name: '直す' })[1]);
    type(within(card()).getByLabelText('ニックネーム'), 'とうさん');
    type(screen.getByLabelText('読み込み'), '{"version":1');
    host = swap(host);
    expect(within(card()).getByLabelText<HTMLInputElement>('ニックネーム').value).toBe('とうさん');
    expect(screen.getByLabelText<HTMLTextAreaElement>('読み込み').value).toBe('{"version":1');

    fireEvent.click(within(card()).getByRole('button', { name: 'やめる' }));
    swap(host);
    expect(card()).toBeNull();
  });

  it('いなくなった家族の直しかけは使わない（ほかの人を直せるまま）', () => {
    openAt('#household');
    const host = begin();
    fireEvent.click(screen.getAllByRole('button', { name: '直す' })[1]);
    swap(host, (s) => ({ ...s, drafts: { ...s.drafts, 'member-edit': { ...(s.drafts['member-edit'] as object), id: 'member_99' } } }));
    expect(card()).toBeNull();
    expect(screen.getAllByRole<HTMLButtonElement>('button', { name: '直す' })[0].disabled).toBe(false);
  });

  it('とても長い貼り付けは渡さない（ほかの書きかけは渡す）', () => {
    openAt('#household');
    const host = begin();
    type(composer(), '今日は');
    type(screen.getByLabelText('読み込み'), 'あ'.repeat(20_001));
    const { drafts } = host.take();
    expect(drafts).not.toHaveProperty('import-text');
    expect(drafts.talk).toBe('今日は');
  });

  it('閉じた画面の書きかけは、開き直しても戻さない', () => {
    openAt('#household');
    let host = begin();
    type(screen.getByLabelText('読み込み'), '{"version":1');
    host = swap(host);
    press('戻る');
    expect(host.take().drafts).not.toHaveProperty('import-text');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'メニュー' })).getByRole('button', { name: '家族と設定' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('読み込み').value).toBe('');
  });
});

describe('世界の料理の選びかけ', () => {
  const land = (name: string) => [...document.querySelectorAll('.land')].find((e) => e.querySelector('.land-name')?.textContent === name) as HTMLElement;
  const chosen = () => [...document.querySelectorAll('.land.is-on .land-name')].map((e) => e.textContent);
  const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });
  const saved = () => (JSON.parse(window.localStorage.getItem(STORAGE_KEY) as string) as AppState).household.settings.world;

  it('選びかけの国・日の数・お店が戻る。献立を組むまで、設定は変わらない', () => {
    openAt('#world');
    const host = begin();
    fireEvent.click(land('韓国'));
    fireEvent.click(land('インド'));
    fireEvent.click(radio('週に2日'));
    fireEvent.click(radio('大きめの店も'));
    swap(host);
    expect(chosen()).toEqual(['韓国', 'インド']);
    expect(radio('週に2日').checked).toBe(true);
    expect(radio('大きめの店も').checked).toBe(true);
    expect(saved()).toBeUndefined();
    press('この国で献立を組む');
    expect(saved()).toEqual({ countries: ['kr', 'in'], days: 2, access: 'large' });
  });

  it('形が違う選びかけは使わない。閉じた画面の選びかけは、開き直しても戻さない', () => {
    openAt('#world');
    let host = begin();
    fireEvent.click(land('韓国'));
    host = swap(host, (s) => ({ ...s, drafts: { ...s.drafts, world: { countries: ['fr'], days: 2, access: 'near' } } }));
    expect(chosen()).toEqual(['おまかせ']);
    fireEvent.click(land('韓国'));
    host = swap(host);
    expect(chosen()).toEqual(['韓国']);
    press('戻る');
    expect(host.take().drafts).not.toHaveProperty('world');
  });
});

describe('「今週のおすすめ」の選びかけ', () => {
  const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });

  it('選び直した所が、新しい版でも残る。何も選び直していなければ、渡さない。形の違うものは使わない', () => {
    openAt('#osusume');
    let host = begin();
    expect(host.take().drafts).not.toHaveProperty('osusume');
    fireEvent.click(radio('1万円'));
    press('タイ');
    host = swap(host);
    expect(radio('1万円').checked).toBe(true);
    expect(screen.getByRole('button', { name: 'タイ' }).getAttribute('aria-pressed')).toBe('true');
    swap(host, (s) => ({ ...s, drafts: { ...s.drafts, osusume: { budget: '1万円' } } }));
    expect(radio('目安なし').checked).toBe(true);
    expect(screen.getByRole('button', { name: 'おまかせ' }).getAttribute('aria-pressed')).toBe('true');
  });
});
