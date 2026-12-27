// 画面に渡す、端末の機能：サーバーへの頼み方・共有・控えの読み書き。端末の部品（Capacitor）は偽物に差し替える。
import { KeepAwake } from '@capacitor-community/keep-awake';
import { Clipboard } from '@capacitor/clipboard';
import { CapacitorHttp } from '@capacitor/core';
import { Haptics } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { SERVER, createDevice, mirrorStore, within } from './device';

vi.mock('@capacitor/core', () => ({ CapacitorHttp: { request: vi.fn() }, registerPlugin: vi.fn(() => ({})) }));
vi.mock('@capacitor-community/keep-awake', () => ({ KeepAwake: { keepAwake: vi.fn(), allowSleep: vi.fn() } }));
vi.mock('@capacitor/clipboard', () => ({ Clipboard: { write: vi.fn() } }));
vi.mock('@capacitor/haptics', () => ({ Haptics: { vibrate: vi.fn() } }));
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: vi.fn(), set: vi.fn() } }));
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));
vi.mock('./notices', () => ({ createNotices: (platform: string) => ({ platform }) }));

const mirror = vi.fn();
const make = () => createDevice('android', '1.2.3', mirror);

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('サーバーに頼む', () => {
  const request = vi.mocked(CapacitorHttp.request);

  test('画面で使うページからの道を、ホーム画面に置く版のサーバーの住所にして、JSON で送る', async () => {
    request.mockResolvedValue({ status: 200, data: { commands: [] }, headers: {}, url: '' });
    const body = { text: 'あした外食' };
    await expect(make().request('./api/parse', { method: 'POST', body, timeoutMs: 20_000 })).resolves.toEqual({ status: 200, data: { commands: [] } });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]![0]).toEqual({
      url: 'https://kimetoku.netlify.app/api/parse',
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      data: body,
      responseType: 'json',
      connectTimeout: 10_000,
      readTimeout: 20_000,
    });
  });

  test('送る物がなければ、本文も Content-Type も付けない。失敗の番号も、そのまま返す', async () => {
    request.mockResolvedValue({ status: 502, data: { error: 'no_answer' }, headers: {}, url: '' });
    await expect(make().request('./api/osusume', { method: 'GET', timeoutMs: 4000 })).resolves.toEqual({ status: 502, data: { error: 'no_answer' } });
    const sent = request.mock.calls[0]![0];
    expect(sent.headers).toEqual({ Accept: 'application/json' });
    expect('data' in sent).toBe(false);
    expect(sent.connectTimeout).toBe(4000);
    expect(new URL(sent.url).origin + '/').toBe(SERVER);
  });

  test('届かなければ投げる。答えが来ないときも、決めた長さで投げる', async () => {
    request.mockRejectedValueOnce(new Error('offline'));
    await expect(make().request('./api/parse', { method: 'GET', timeoutMs: 1000 })).rejects.toThrow('offline');
    vi.useFakeTimers();
    request.mockReturnValueOnce(new Promise(() => undefined));
    const waiting = expect(make().request('./api/parse', { method: 'GET', timeoutMs: 1000 })).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(1000);
    await waiting;
  });
});

describe('共有・コピー・画面を消さない・ふるえる', () => {
  test('共有は、送った・閉じた・出せなかった、を分ける', async () => {
    const share = vi.mocked(Share.share);
    const d = make();
    share.mockResolvedValueOnce({ activityType: 'x' });
    await expect(d.share('買い物リスト', '・卵')).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: '買い物リスト', text: '・卵', dialogTitle: '買い物リスト' });
    share.mockRejectedValueOnce(new Error('Share canceled'));
    await expect(d.share('a', 'b')).resolves.toBe('cancelled');
    share.mockRejectedValueOnce(new Error('Sharing is not available'));
    await expect(d.share('a', 'b')).resolves.toBe('failed');
  });

  test('コピーできなければ投げる（画面が、選んでコピーする形にする）', async () => {
    vi.mocked(Clipboard.write).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('no'));
    const d = make();
    await d.copy('文');
    expect(Clipboard.write).toHaveBeenCalledWith({ string: '文' });
    await expect(d.copy('文')).rejects.toThrow('no');
  });

  test('画面を消さない・元に戻す。できなければ false', async () => {
    vi.mocked(KeepAwake.keepAwake).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('no'));
    vi.mocked(KeepAwake.allowSleep).mockResolvedValueOnce(undefined);
    const d = make();
    await expect(d.keepAwake(true)).resolves.toBe(true);
    await expect(d.keepAwake(false)).resolves.toBe(true);
    expect(KeepAwake.allowSleep).toHaveBeenCalledTimes(1);
    await expect(d.keepAwake(true)).resolves.toBe(false);
  });

  test('ふるえられなくても、投げない', async () => {
    vi.mocked(Haptics.vibrate).mockRejectedValueOnce(new Error('no'));
    expect(() => make().vibrate()).not.toThrow();
    await Promise.resolve();
  });

  test('版・端末の種類・控えの書き口を、そのまま渡す', () => {
    const d = make();
    expect([d.platform, d.version]).toEqual(['android', '1.2.3']);
    d.mirror('k', 'v');
    expect(mirror).toHaveBeenCalledWith('k', 'v');
  });
});

describe('控えの置き場', () => {
  test('読む・書く', async () => {
    vi.mocked(Preferences.get).mockResolvedValueOnce({ value: '記録' }).mockResolvedValueOnce({ value: null });
    await expect(mirrorStore.get('a')).resolves.toBe('記録');
    await expect(mirrorStore.get('a')).resolves.toBeNull();
    vi.mocked(Preferences.set).mockResolvedValueOnce(undefined);
    await mirrorStore.set('a', '記録');
    expect(Preferences.set).toHaveBeenCalledWith({ key: 'a', value: '記録' });
  });

  test('読むのに時間がかかりすぎたら、あきらめる（あとから届いた控えで、新しい記録を消さない）', async () => {
    vi.useFakeTimers();
    let answer: (v: { value: string }) => void = () => undefined;
    vi.mocked(Preferences.get).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const got = expect(mirrorStore.get('a')).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(3000);
    await got;
    answer({ value: '古い' });
  });
});

test('within は、間に合えばその答え・間に合わなければ投げる', async () => {
  await expect(within(Promise.resolve(1), 50)).resolves.toBe(1);
  await expect(within(Promise.reject(new Error('x')), 50)).rejects.toThrow('x');
  await expect(within(new Promise(() => undefined), 5)).rejects.toThrow('timeout');
});
