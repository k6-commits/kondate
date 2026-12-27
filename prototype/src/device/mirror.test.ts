// 保存した物の控え（スマホアプリ）：書いた物を控えに写し、起動のときに新しいほうへ合わせる。
import type { MirrorStore } from './mirror';
import { COUNT_KEY, MIRROR_KEY, MIRROR_WAIT_MS, createMirror } from './mirror';

const KEYS = ['state', 'ui', 'cook'];

/** localStorage の代わり。 */
function memory(init: Record<string, string> = {}) {
  const map = new Map(Object.entries(init));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

/** アプリの保存場所の代わり。 */
function nativeStore(init: Record<string, string> = {}) {
  const map = new Map(Object.entries(init));
  const set = vi.fn(async (k: string, v: string) => void map.set(k, v));
  return { map, set, store: { get: async (k) => map.get(k) ?? null, set } satisfies MirrorStore };
}

const copyOf = (n: { map: Map<string, string> }) => JSON.parse(n.map.get(MIRROR_KEY) ?? 'null') as { count: number; entries: Record<string, string> } | null;

/** 画面が localStorage に書いたときと同じ順（書いてから知らせる）。 */
function save(local: ReturnType<typeof memory>, mirror: ReturnType<typeof createMirror>, key: string, text: string | null) {
  if (text === null) local.removeItem(key);
  else local.setItem(key, text);
  mirror.write(key, text);
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('控えに写す', () => {
  test('続けて書いた分は、少し待ってから、まとめて1回で写す', async () => {
    const local = memory();
    const native = nativeStore();
    const m = createMirror(native.store, local, KEYS);
    save(local, m, 'ui', 'u1');
    save(local, m, 'state', 's1');
    save(local, m, 'state', 's2');
    expect(native.set).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(MIRROR_WAIT_MS);
    expect(native.set).toHaveBeenCalledTimes(1);
    expect(copyOf(native)).toEqual({ count: 3, entries: { state: 's2', ui: 'u1' } });
  });

  test('消したとき（リセット・料理の終わり）は、すぐに写す', async () => {
    const local = memory({ state: 's', ui: 'u', cook: 'c', [COUNT_KEY]: '7' });
    const native = nativeStore();
    const m = createMirror(native.store, local, KEYS);
    save(local, m, 'cook', null);
    await vi.advanceTimersByTimeAsync(0);
    expect(copyOf(native)).toEqual({ count: 8, entries: { state: 's', ui: 'u' } });
  });

  test('flush は、待っている分をすぐに写す。写す物がなければ、書かない', async () => {
    const local = memory();
    const native = nativeStore();
    const m = createMirror(native.store, local, KEYS);
    await m.flush();
    expect(native.set).not.toHaveBeenCalled();
    save(local, m, 'state', 's1');
    await m.flush();
    expect(copyOf(native)?.entries.state).toBe('s1');
    await vi.advanceTimersByTimeAsync(MIRROR_WAIT_MS * 3);
    expect(native.set).toHaveBeenCalledTimes(1);
  });

  test('写せなかったら、次に裏に回るときに、もう一度写す', async () => {
    const local = memory();
    const native = nativeStore();
    native.set.mockRejectedValueOnce(new Error('いっぱい'));
    const m = createMirror(native.store, local, KEYS);
    save(local, m, 'state', 's1');
    await m.flush();
    expect(copyOf(native)).toBeNull();
    await m.flush();
    expect(copyOf(native)?.entries.state).toBe('s1');
  });

  test('控えを取らない名前は、数えも写しもしない', async () => {
    const local = memory();
    const native = nativeStore();
    const m = createMirror(native.store, local, KEYS);
    save(local, m, 'other', 'x');
    await vi.advanceTimersByTimeAsync(MIRROR_WAIT_MS);
    expect(native.set).not.toHaveBeenCalled();
    expect(local.getItem(COUNT_KEY)).toBeNull();
  });
});

describe('起動のときに、新しいほうへ合わせる', () => {
  const copy = (count: number, entries: Record<string, string>) => ({ [MIRROR_KEY]: JSON.stringify({ count, entries }) });

  test('localStorage が空（スマホを替えた・端末に消された）なら、控えから戻す', async () => {
    const local = memory();
    const m = createMirror(nativeStore(copy(12, { state: 's', ui: 'u' })).store, local, KEYS);
    expect(await m.restore()).toBe(true);
    expect(Object.fromEntries(local.map)).toEqual({ state: 's', ui: 'u', [COUNT_KEY]: '12' });
  });

  test('localStorage が古い（書く前に終わった）なら、控えに合わせる。控えにない物は消す', async () => {
    const local = memory({ state: 's-old', ui: 'u-old', cook: 'c-old', [COUNT_KEY]: '9' });
    const m = createMirror(nativeStore(copy(10, { state: 's-new', ui: 'u-old' })).store, local, KEYS);
    expect(await m.restore()).toBe(true);
    expect(Object.fromEntries(local.map)).toEqual({ state: 's-new', ui: 'u-old', [COUNT_KEY]: '10' });
  });

  test('localStorage のほうが新しければ、そのまま使い、控えを新しくする', async () => {
    const local = memory({ state: 's-new', [COUNT_KEY]: '11' });
    const native = nativeStore(copy(10, { state: 's-old' }));
    const m = createMirror(native.store, local, KEYS);
    expect(await m.restore()).toBe(false);
    expect(local.getItem('state')).toBe('s-new');
    await vi.advanceTimersByTimeAsync(MIRROR_WAIT_MS);
    expect(copyOf(native)).toEqual({ count: 11, entries: { state: 's-new' } });
  });

  test('同じ番号なら、何もしない。はじめての起動でも、何もしない', async () => {
    const local = memory({ state: 's', [COUNT_KEY]: '4' });
    const native = nativeStore(copy(4, { state: 's' }));
    expect(await createMirror(native.store, local, KEYS).restore()).toBe(false);
    const first = nativeStore();
    expect(await createMirror(first.store, memory(), KEYS).restore()).toBe(false);
    await vi.advanceTimersByTimeAsync(MIRROR_WAIT_MS * 3);
    expect(native.set).not.toHaveBeenCalled();
    expect(first.set).not.toHaveBeenCalled();
  });

  test('リセットしたあとに localStorage が古いまま開いても、消した家族は戻らない', async () => {
    const native = nativeStore();
    const local = memory({ state: 's', [COUNT_KEY]: '5' });
    const m = createMirror(native.store, local, KEYS);
    for (const k of KEYS) save(local, m, k, null);
    await m.flush();
    // 端末に書く前にアプリが終わって、localStorage が、消す前に戻った。
    const stale = memory({ state: 's', [COUNT_KEY]: '5' });
    expect(await createMirror(native.store, stale, KEYS).restore()).toBe(true);
    expect(stale.getItem('state')).toBeNull();
  });

  test('控えが壊れている・読めないときは、localStorage のまま始める', async () => {
    for (const raw of ['{', '[]', '{"count":"9","entries":{}}', '{"count":9}', 'null']) {
      const local = memory({ state: 's', [COUNT_KEY]: '1' });
      expect(await createMirror(nativeStore({ [MIRROR_KEY]: raw }).store, local, KEYS).restore()).toBe(false);
      expect(local.getItem('state')).toBe('s');
    }
    const local = memory({ state: 's' });
    const broken: MirrorStore = { get: () => Promise.reject(new Error('読めない')), set: async () => undefined };
    expect(await createMirror(broken, local, KEYS).restore()).toBe(false);
    expect(local.getItem('state')).toBe('s');
  });
});
