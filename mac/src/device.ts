// 画面（../prototype/src）に渡す、Mac の機能。窓口の形と決まりは ../prototype/src/device/index.ts、本体は app/Bridge.swift。
import type { Device, DeviceNotices, NoticePermission } from '../../prototype/src/device';
import { readNoticeTarget } from '../../prototype/src/device';
import type { MirrorStore } from '../../prototype/src/device/mirror';
import type { Spot } from './bridge';
import { call, listen } from './bridge';

/** AI の口があるサーバー（ホーム画面に置く版・スマホアプリと同じ）。 */
export const SERVER = 'https://kimetoku.netlify.app/';

/** 起動のとき、控えを読むのを待つ長さ。これを過ぎたら、控えを使わずに始める。 */
const STORE_WAIT_MS = 3000;
/** これより先の通知だけを頼む（過ぎた時刻で頼むと、その場ですぐに出てしまう）。 */
const MARGIN_MS = 500;

/** ms のあいだに終わらなければ、投げる（あとから来た答えは捨てる）。 */
export function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** 保存した物の控えの置き場（UserDefaults）。 */
export const mirrorStore: MirrorStore = {
  get: (key) => within(call('read', { key }), STORE_WAIT_MS),
  set: async (key, value) => {
    await call('write', { key, value });
  },
};

/** JSON を読む（JSON でなければ、文字のまま）。 */
function readJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/** いちばんあとに押したボタン（Mac では、押してもフォーカスが移らないので、覚えておく）。 */
let pressed: Element | null = null;

/** 押したボタンを覚え始める（起動のとき、1回だけ）。 */
export function rememberPress(): void {
  document.addEventListener(
    'click',
    ({ target }) => {
      pressed = target instanceof Element ? (target.closest('button') ?? target) : null;
    },
    true,
  );
}

function spotOf(el: Element | null): Spot | null {
  if (!el?.isConnected) return null;
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height };
}

/**
 * 通知を出してよいかを、Mac に聞いてもらう。画面の右上に出る知らせを見のがしても、Mac の設定のほうで決められるので、
 * アプリの窓に戻るたびに、決まったかを確かめる（どちらか先に決まったほうを、答えにする）。
 */
function askPermission(): Promise<NoticePermission> {
  return new Promise<NoticePermission>((resolve, reject) => {
    const check = () => {
      call('permission').then(
        (p) => {
          if (p !== 'prompt') settle(p);
        },
        () => undefined,
      );
    };
    const settle = (p: NoticePermission) => {
      window.removeEventListener('focus', check);
      resolve(p);
    };
    window.addEventListener('focus', check);
    call('ask').then(settle, (error: unknown) => {
      window.removeEventListener('focus', check);
      reject(error instanceof Error ? error : new Error(String(error)));
    });
  });
}

/** 頼んだ通知の予約が、ぜんぶ済むのを待つ口も付ける（アプリが終わる前に使う）。 */
export interface MacNotices extends DeviceNotices {
  idle(): Promise<void>;
}

export function createNotices(): MacNotices {
  // 頼みごとは1つずつ順に（あとから頼んだ予約を、前の取り消しが消さないように）。
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = (work: () => Promise<unknown>): Promise<void> => {
    const done = last.then(work);
    last = done.catch(() => undefined);
    return done.then(() => undefined);
  };
  /** 答えを待っている問い（答えのないうちに、重ねては聞かない）。 */
  let asked: Promise<NoticePermission> | null = null;
  return {
    permission: () => call('permission'),
    ask: () => {
      asked ??= askPermission().finally(() => {
        asked = null;
      });
      return asked;
    },
    replace: (kind, list) =>
      inTurn(() => {
        const soon = Date.now() + MARGIN_MS;
        return call('replace', { kind, list: list.filter((n) => n.at > soon) });
      }),
    clear: (kind) => inTurn(() => call('clear', { kind })),
    exact: async () => true,
    askExact: async () => undefined,
    openSettings: async () => {
      await call('noticeSettings');
    },
    onTap: (handle) =>
      listen('tap', (detail) => {
        const target = readNoticeTarget(detail);
        if (target) handle(target);
      }),
    idle: async () => {
      await last;
    },
  };
}

export function createDevice(version: string, mirror: Device['mirror'], notices: DeviceNotices): Device {
  return {
    platform: 'mac',
    version,
    async request(path, { method, body, timeoutMs }) {
      // 画面の fetch ではなく、窓のほうの通信で頼む（画面はサーバーと別の場所で開いているので、fetch だとサーバーが断る）。
      const { status, text } = await within(
        call('request', { url: new URL(path, SERVER).href, method, body: body === undefined ? null : JSON.stringify(body), timeoutMs }),
        timeoutMs,
      );
      return { status, data: readJson(text) };
    },
    // 題は、Mac の共有の画面では使う所がない（メールの題は、自分で書く）。
    share: (_title, text) => call('share', { text, spot: spotOf(pressed) }),
    copy: async (text) => {
      await call('copy', { text });
    },
    async keepAwake(on) {
      try {
        return await call('awake', { on });
      } catch {
        return false;
      }
    },
    vibrate() {
      // Mac は、ふるえない。代わりに、Dock の絵をはねさせる。
      void call('attention').catch(() => undefined);
    },
    mirror,
    notices,
  };
}
