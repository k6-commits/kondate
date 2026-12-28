// 画面（../prototype/src）に渡す、端末の機能。窓口の形と決まりは ../prototype/src/device/index.ts。
import { KeepAwake } from '@capacitor-community/keep-awake';
import { Clipboard } from '@capacitor/clipboard';
import { CapacitorHttp } from '@capacitor/core';
import { Haptics } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import type { Device } from '../../prototype/src/device';
import type { MirrorStore } from '../../prototype/src/device/mirror';
import { createNotices } from './notices';

/** AI の口があるサーバー（ホーム画面に置く版と同じ）。 */
export const SERVER = 'https://kimetoku.netlify.app/';

/** 起動のとき、控えを読むのを待つ長さ。これを過ぎたら、控えを使わずに始める。 */
const STORE_WAIT_MS = 3000;
/** つながるまで待つ長さ。 */
const CONNECT_MS = 10_000;

/** ms のあいだに終わらなければ、投げる（あとから来た答えは捨てる）。 */
export function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** 保存した物の控えの置き場（Android は SharedPreferences、iPhone は UserDefaults）。 */
export const mirrorStore: MirrorStore = {
  get: async (key) => (await within(Preferences.get({ key }), STORE_WAIT_MS)).value,
  set: (key, value) => Preferences.set({ key, value }),
};

/** 共有の画面を閉じただけか（部品は、閉じたときも失敗として返す）。 */
function isCancel(e: unknown): boolean {
  return typeof e === 'object' && e !== null && /cancel/i.test(String((e as { message?: unknown }).message));
}

export function createDevice(platform: Exclude<Device['platform'], 'mac'>, version: string, mirror: Device['mirror']): Device {
  return {
    platform,
    version,
    async request(path, { method, body, timeoutMs }) {
      // 画面の fetch ではなく、端末の通信で頼む（画面はサーバーと別の場所で開いているので、fetch だとサーバーが断る）。
      const json = 'application/json';
      const reply = await within(
        CapacitorHttp.request({
          url: new URL(path, SERVER).href,
          method,
          headers: body === undefined ? { Accept: json } : { Accept: json, 'Content-Type': json },
          ...(body === undefined ? {} : { data: body }),
          responseType: 'json',
          connectTimeout: Math.min(CONNECT_MS, timeoutMs),
          readTimeout: timeoutMs,
        }),
        timeoutMs,
      );
      return { status: reply.status, data: reply.data as unknown };
    },
    async share(title, text) {
      try {
        await Share.share({ title, text, dialogTitle: title });
        return 'shared';
      } catch (e) {
        return isCancel(e) ? 'cancelled' : 'failed';
      }
    },
    copy: (text) => Clipboard.write({ string: text }),
    async keepAwake(on) {
      try {
        await (on ? KeepAwake.keepAwake() : KeepAwake.allowSleep());
        return true;
      } catch {
        return false;
      }
    },
    vibrate() {
      void Haptics.vibrate({ duration: 700 }).catch(() => undefined);
    },
    mirror,
    notices: createNotices(platform),
  };
}
