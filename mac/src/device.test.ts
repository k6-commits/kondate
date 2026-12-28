// @vitest-environment jsdom
// 画面に渡す Mac の機能：サーバーへの頼み方・共有・コピー・控えの読み書き・通知。窓のほう（Swift）は偽物に差し替える。
import type { DeviceNotice } from '../../prototype/src/device';
import { call, openBridge } from './bridge';
import { fakeBridge, removeFakeBridge } from './bridge.fake';
import { SERVER, createDevice, createNotices, mirrorStore, rememberPress, within } from './device';

const mirror = vi.fn();
const make = () => createDevice('1.0.0', mirror, createNotices());
const notice = (id: number, at: number): DeviceNotice => ({
  id,
  at,
  title: '今日の夕食',
  body: '親子丼',
  kind: 'daily',
  target: { open: 'dinner', date: '2026-12-29' },
});

let fake: ReturnType<typeof fakeBridge>;
beforeEach(() => {
  fake = fakeBridge();
});
afterEach(() => {
  removeFakeBridge();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('サーバーに頼む', () => {
  test('画面で使うページからの道を、ホーム画面に置く版のサーバーの住所にして、窓のほうの通信で頼む', async () => {
    fake.answers.request = () => ({ status: 200, text: '{"commands":[]}' });
    const body = { text: 'あした外食' };
    await expect(make().request('./api/parse', { method: 'POST', body, timeoutMs: 20_000 })).resolves.toEqual({ status: 200, data: { commands: [] } });
    expect(fake.calls).toEqual([
      { call: 'request', url: 'https://kimetoku.netlify.app/api/parse', method: 'POST', body: JSON.stringify(body), timeoutMs: 20_000 },
    ]);
    expect(new URL(String(fake.calls[0]!.url)).origin + '/').toBe(SERVER);
  });

  test('送る物がなければ、本文は null。失敗の番号も、JSON でない答えも、そのまま返す', async () => {
    fake.answers.request = () => ({ status: 502, text: 'Bad gateway' });
    await expect(make().request('./api/osusume', { method: 'GET', timeoutMs: 4000 })).resolves.toEqual({ status: 502, data: 'Bad gateway' });
    expect(fake.calls[0]!.body).toBeNull();
  });

  test('届かなければ投げる。答えが来ないときも、決めた長さで投げる', async () => {
    fake.answers.request = () => {
      throw new Error('offline');
    };
    await expect(make().request('./api/parse', { method: 'GET', timeoutMs: 1000 })).rejects.toThrow('offline');
    vi.useFakeTimers();
    fake.answers.request = () => new Promise(() => undefined);
    const waiting = expect(make().request('./api/parse', { method: 'GET', timeoutMs: 1000 })).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(1000);
    await waiting;
  });
});

describe('共有・コピー・画面を消さない・気づいてもらう', () => {
  test('共有は、押したボタンの所から出す（場所がわからなければ、窓のほうに任せる）', async () => {
    fake.answers.share = () => 'cancelled';
    rememberPress();
    const button = document.createElement('button');
    const icon = document.createElement('span');
    button.append(icon);
    button.getBoundingClientRect = () => ({ x: 10, y: 20, width: 100, height: 40 }) as DOMRect;
    document.body.append(button);
    icon.click();
    await expect(make().share('買い物リスト', '・卵')).resolves.toBe('cancelled');
    expect(fake.calls[0]).toEqual({ call: 'share', text: '・卵', spot: { x: 10, y: 20, width: 100, height: 40 } });
    button.remove();
    await make().share('買い物リスト', '・卵');
    expect(fake.calls[1]!.spot).toBeNull();
  });

  test('コピー・画面を消さない・Dock の絵をはねさせる', async () => {
    fake.answers.awake = ({ on }) => on;
    const d = make();
    await d.copy('・卵');
    await expect(d.keepAwake(true)).resolves.toBe(true);
    await expect(d.keepAwake(false)).resolves.toBe(false);
    d.vibrate();
    expect(fake.calls).toEqual([{ call: 'copy', text: '・卵' }, { call: 'awake', on: true }, { call: 'awake', on: false }, { call: 'attention' }]);
    fake.answers.awake = () => {
      throw new Error('だめ');
    };
    await expect(d.keepAwake(true)).resolves.toBe(false);
  });

  test('Mac のアプリの中でなければ、投げる', async () => {
    removeFakeBridge();
    await expect(call('version')).rejects.toThrow('Mac のアプリの中ではありません');
  });
});

describe('控えの読み書き', () => {
  test('窓のほうの保存場所に、読み書きする', async () => {
    const kept = new Map<string, string>();
    fake.answers.read = ({ key }) => kept.get(String(key)) ?? null;
    fake.answers.write = ({ key, value }) => {
      kept.set(String(key), String(value));
    };
    await expect(mirrorStore.get('a')).resolves.toBeNull();
    await mirrorStore.set('a', '1');
    await expect(mirrorStore.get('a')).resolves.toBe('1');
  });

  test('控えを読めないままなら、3秒であきらめる', async () => {
    vi.useFakeTimers();
    fake.answers.read = () => new Promise(() => undefined);
    const waiting = expect(mirrorStore.get('a')).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(3000);
    await waiting;
  });
});

describe('通知', () => {
  test('頼まれた順に、1つずつ頼む。過ぎた時刻の分は、頼まない', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const order: string[] = [];
    fake.answers.replace = async () => {
      await within(new Promise((resolve) => setTimeout(resolve, 100)), 1000);
      order.push('replace');
    };
    fake.answers.clear = () => {
      order.push('clear');
    };
    const notices = createNotices();
    const first = notices.replace('daily', [notice(1, 999_000), notice(2, 1_000_400), notice(3, 1_060_000)]);
    const second = notices.clear('timer');
    let idle = false;
    void notices.idle().then(() => {
      idle = true;
    });
    await vi.advanceTimersByTimeAsync(50);
    expect(idle).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    await Promise.all([first, second]);
    expect(order).toEqual(['replace', 'clear']);
    expect(idle).toBe(true);
    const list = fake.named('replace')[0]!.list as DeviceNotice[];
    expect(list.map((n) => n.id)).toEqual([3]);
  });

  test('1つ失敗しても、次の頼みは続ける', async () => {
    fake.answers.replace = () => {
      throw new Error('だめ');
    };
    const notices = createNotices();
    await expect(notices.replace('daily', [])).rejects.toThrow('だめ');
    await expect(notices.clear('daily')).resolves.toBeUndefined();
  });

  test('押された通知の行き先を、画面に渡す。知らない形なら渡さない', async () => {
    openBridge();
    const taps = vi.fn();
    const stop = createNotices().onTap(taps);
    await window.kimetoku!('tap', { open: 'dinner', date: '2026-12-29' });
    await window.kimetoku!('tap', { open: 'なにか' });
    await window.kimetoku!('tap', null);
    expect(taps.mock.calls).toEqual([[{ open: 'dinner', date: '2026-12-29' }]]);
    stop();
    await window.kimetoku!('tap', { open: 'dinner', date: '2026-12-29' });
    expect(taps).toHaveBeenCalledTimes(1);
  });
});
