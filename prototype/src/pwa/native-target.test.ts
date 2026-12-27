// @vitest-environment jsdom
// スマホアプリの版（vite の mode が 'native'。../mobile が組み立てる）：ホーム画面に置く版だけの物（サービスワーカー・
// 「アプリとして入れる」・保存の依頼）は、何もしない。
const stubbed: Array<[object, string]> = [];
function stub(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, configurable: true, writable: true });
  stubbed.push([target, key]);
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('MODE', 'native');
  vi.stubEnv('DEV', false);
});
afterEach(() => {
  for (const [target, key] of stubbed.splice(0)) Reflect.deleteProperty(target, key);
  vi.unstubAllEnvs();
});

describe("'native' の版（スマホアプリ）", () => {
  it('APP_TARGET は native', async () => {
    expect((await import('./index')).APP_TARGET).toBe('native');
  });

  it('サービスワーカーを登録しない・保存を頼まない・「アプリとして入れる」を聞かない', async () => {
    const register = vi.fn();
    const persist = vi.fn(async () => true);
    stub(navigator, 'serviceWorker', { register, addEventListener: vi.fn() });
    stub(navigator, 'storage', { persist, persisted: vi.fn(async () => false) });
    const pwa = await import('./index');
    await import('./updates');
    const onUpdateReady = vi.fn();
    pwa.registerServiceWorker(onUpdateReady);
    pwa.applyUpdate();
    await expect(pwa.requestPersistentStorage()).resolves.toBe(false);
    const onAvailable = vi.fn();
    const stop = pwa.listenInstallPrompt(onAvailable);
    const event = new Event('beforeinstallprompt', { cancelable: true });
    window.dispatchEvent(event);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(register).not.toHaveBeenCalled();
    expect(persist).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(onAvailable).not.toHaveBeenCalled();
    expect(() => stop()).not.toThrow();
  });
});
