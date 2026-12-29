// 窓のほう（app/Bridge.swift）への頼みごとと、窓のほうからの知らせ。
import type { DeviceNotice, NoticeKind, NoticePermission, ShareResult } from '../../prototype/src/device';

/** 押したボタンの場所（ページの左上から。共有の画面を、そこから出す）。 */
export interface Spot {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 頼みごとの名前と、[渡す物, 返る物]。 */
interface Calls {
  version: [object, string];
  /** 保存した物の控え（UserDefaults）。 */
  read: [{ key: string }, string | null];
  write: [{ key: string; value: string }, null];
  /** サーバーに頼む。返る物は、答えの番号と、本文の文字。届かない・時間切れのときは、投げる。 */
  request: [{ url: string; method: string; body: string | null; timeoutMs: number }, { status: number; text: string }];
  share: [{ text: string; spot: Spot | null }, ShareResult];
  copy: [{ text: string }, null];
  /** 画面が消えないようにする（on）・元に戻す。 */
  awake: [{ on: boolean }, boolean];
  /** Dock の絵をはねさせて、気づいてもらう（ほかのアプリを使っているときだけ）。 */
  attention: [object, null];
  permission: [object, NoticePermission];
  ask: [object, NoticePermission];
  replace: [{ kind: NoticeKind; list: readonly DeviceNotice[] }, null];
  clear: [{ kind: NoticeKind }, null];
  /** Mac の設定の、このアプリの通知の画面を開く。 */
  noticeSettings: [object, null];
  /** いちばん上の帯をつかんだ（窓を動かす）。twice は、続けて2回押したとき（窓を広げるなど、Mac の設定のとおりに）。 */
  grab: [{ twice: boolean }, null];
  /** 書きかけ（確定する前）の文字が、できた・なくなった。 */
  composing: [{ on: boolean }, null];
  /** 画面が描けた（見せてよい。押された通知があれば、ここから届く）。 */
  ready: [object, null];
}

interface Handler {
  postMessage(message: unknown): Promise<unknown>;
}

declare global {
  interface Window {
    webkit?: { messageHandlers?: { kimetoku?: Handler } };
    /** 窓のほうが呼ぶ。返した Promise が済むまで、待ってもらえる。 */
    kimetoku?: (name: string, detail: unknown) => Promise<void>;
  }
}

/** 窓のほうに頼む。できなければ投げる。 */
export async function call<K extends keyof Calls>(name: K, args: Calls[K][0] = {}): Promise<Calls[K][1]> {
  const handler = window.webkit?.messageHandlers?.kimetoku;
  if (!handler) throw new Error('Mac のアプリの中ではありません。');
  return (await handler.postMessage({ ...args, call: name })) as Calls[K][1];
}

/** 窓のほうからの知らせの名前。 */
type News =
  /** 通知が押された（detail は行き先）。 */
  | 'tap'
  /** 上のメニューで、画面が選ばれた（detail は画面の名前）。 */
  | 'go'
  | 'back'
  | 'help'
  /** 画面の拡大と、フルスクリーンかどうか（detail は { zoom, full }）。 */
  | 'look'
  /** アプリが終わる。 */
  | 'quit';

type Listener = (detail: unknown) => void | Promise<void>;
const listeners = new Map<string, Set<Listener>>();

/** 窓のほうからの知らせを受け取る。返した関数で、やめる。 */
export function listen(name: News, run: Listener): () => void {
  const set = listeners.get(name) ?? new Set();
  listeners.set(name, set);
  set.add(run);
  return () => set.delete(run);
}

/** 窓のほうから呼べるようにする（起動のとき、1回だけ）。 */
export function openBridge(): void {
  window.kimetoku = async (name, detail) => {
    await Promise.all([...(listeners.get(name) ?? [])].map(async (run) => run(detail)));
  };
}
