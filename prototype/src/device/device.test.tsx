// @vitest-environment jsdom
// 端末の機能への窓口：スマホアプリでは端末の機能を、ブラウザでは、これまでどおりブラウザの機能を使う。［戻る］は、手前から。
import { cleanup, render } from '@testing-library/react';
import { canShareText, clipboard, device, forDevice, onMac, sendLabel, setDevice, shareText } from './index';
import type { Device, ShareResult } from './index';
import { pressBack, useDeviceBack } from './back';

function fakeDevice(over: Partial<Device> = {}): Device {
  return {
    platform: 'android',
    version: '1.0.0',
    request: vi.fn(async () => ({ status: 200, data: {} })),
    share: vi.fn(async (): Promise<ShareResult> => 'shared'),
    copy: vi.fn(async () => undefined),
    keepAwake: vi.fn(async () => true),
    vibrate: vi.fn(),
    mirror: vi.fn(),
    notices: {
      permission: async () => 'granted',
      ask: async () => 'granted',
      replace: async () => undefined,
      clear: async () => undefined,
      exact: async () => true,
      askExact: async () => undefined,
      openSettings: async () => undefined,
      onTap: () => () => undefined,
    },
    ...over,
  };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  cleanup();
  setDevice(null);
  Reflect.deleteProperty(window.navigator, 'share');
  Reflect.deleteProperty(window.navigator, 'clipboard');
});

describe('共有とコピー', () => {
  test('ブラウザでは、ブラウザの共有とクリップボードを使う', async () => {
    expect(device()).toBeNull();
    expect(canShareText()).toBe(false);
    expect(clipboard()).toBeUndefined();
    const share = vi.fn(async () => undefined);
    Object.defineProperty(window.navigator, 'share', { configurable: true, value: share });
    const fail = vi.fn();
    expect(canShareText()).toBe(true);
    shareText('題', '文', fail);
    expect(share).toHaveBeenCalledWith({ title: '題', text: '文' });
    share.mockRejectedValueOnce(Object.assign(new Error('閉じた'), { name: 'AbortError' }));
    shareText('題', '文', fail);
    await settle();
    expect(fail).not.toHaveBeenCalled();
    share.mockRejectedValueOnce(new Error('だめ'));
    shareText('題', '文', fail);
    await settle();
    expect(fail).toHaveBeenCalledTimes(1);
  });

  test('スマホアプリでは、端末の機能を使う。閉じただけなら、失敗にしない', async () => {
    const share = vi.fn<Device['share']>();
    const d = fakeDevice({ share });
    setDevice(d);
    expect(canShareText()).toBe(true);
    await clipboard()?.writeText('文');
    expect(d.copy).toHaveBeenCalledWith('文');
    const fail = vi.fn();
    for (const [answer, failed] of [
      ['shared', 0],
      ['cancelled', 0],
      ['failed', 1],
    ] as const) {
      fail.mockClear();
      share.mockResolvedValueOnce(answer);
      shareText('題', '文', fail);
      await settle();
      expect(fail).toHaveBeenCalledTimes(failed);
    }
    fail.mockClear();
    share.mockRejectedValueOnce(new Error('だめ'));
    shareText('題', '文', fail);
    await settle();
    expect(fail).toHaveBeenCalledTimes(1);
  });
});

describe('Mac の言い方', () => {
  test('Mac のアプリだけ、文の「スマホ」を「Mac」にして、前後を空ける', () => {
    const text = 'スマホの設定で変えられます。このスマホの中だけで、スマホの通知で知らせます。';
    expect(onMac()).toBe(false);
    expect(forDevice(text)).toBe(text);
    setDevice(fakeDevice({ platform: 'ios' }));
    expect(onMac()).toBe(false);
    expect(forDevice(text)).toBe(text);
    expect(sendLabel()).toBe('LINE などで送る');
    setDevice(fakeDevice({ platform: 'mac' }));
    expect(onMac()).toBe(true);
    expect(forDevice(text)).toBe('Mac の設定で変えられます。この Mac の中だけで、Mac の通知で知らせます。');
    expect(sendLabel()).toBe('メールなどで送る');
  });
});

describe('端末の［戻る］', () => {
  function Part({ level, run }: { level: number; run: () => boolean }) {
    useDeviceBack(level, run);
    return null;
  }

  test('手前（番号の大きいほう）から順に聞き、閉じた所で止まる', () => {
    const asked: string[] = [];
    const say = (name: string, closes: boolean) => () => {
      asked.push(name);
      return closes;
    };
    const view = render(
      <>
        <Part level={2} run={say('確認', false)} />
        <Part level={0} run={say('アプリ', true)} />
        <Part level={1} run={say('画面', true)} />
      </>,
    );
    expect(pressBack()).toBe(true);
    expect(asked).toEqual(['確認', '画面']);
    // 画面が閉じたら、アプリに聞く。
    asked.length = 0;
    view.rerender(<Part key="app" level={0} run={say('アプリ', false)} />);
    expect(pressBack()).toBe(false);
    expect(asked).toEqual(['アプリ']);
    view.unmount();
    expect(pressBack()).toBe(false);
  });

  test('描き直したら、新しいほうの処理を使う', () => {
    const view = render(<Part level={0} run={() => false} />);
    expect(pressBack()).toBe(false);
    view.rerender(<Part level={0} run={() => true} />);
    expect(pressBack()).toBe(true);
  });
});
