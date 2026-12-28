// 端末の機能への窓口。端末に入れるアプリ（mobile/ のスマホアプリと、mac/ の Mac アプリ）だけが、起動のときに setDevice で端末の機能を渡す。
//
// ブラウザで動く版（claude.ai の Artifact・ホーム画面に置く版・開発用）では device() が null のままで、画面は、いつもどおり
// ブラウザの機能（navigator.share・クリップボード・wakeLock・fetch）を使う。
//
// ここは、アプリの土台（スマホは Capacitor、Mac は Swift で書いた小さな窓）を知らない。土台を使うのは mobile/ と mac/ だけで、画面（src/ui）は
// ここだけを見る。

/** 共有の結果。shared：相手のアプリに渡した／cancelled：送らずに閉じた／failed：共有の画面を出せなかった。 */
export type ShareResult = 'shared' | 'cancelled' | 'failed';

/** サーバーの答え。data は JSON を読んだ値（JSON でなければ、文字のまま）。 */
export interface DeviceReply {
  status: number;
  data: unknown;
}

export interface DeviceRequest {
  method: 'GET' | 'POST';
  /** JSON にして送る値。 */
  body?: unknown;
  timeoutMs: number;
}

/** 端末の通知を、出してよいか。prompt：まだ聞いていない（聞ける）／denied：断られた（端末の設定で変える）。 */
export type NoticePermission = 'granted' | 'prompt' | 'denied';

/** daily：今日の夕食・買い物の日。timer：料理のタイマー（できるだけ時刻どおりに、音を出して）。 */
export type NoticeKind = 'daily' | 'timer';

/** 料理のタイマーの通知の、はじめの番号。これより小さい番号は、毎日の知らせ（daily）。 */
export const TIMER_NOTICE_ID = 3_000_000;

/** 番号から、通知の種類を知る（もう出ている通知は、番号しか分からないことがある）。 */
export function noticeKind(id: number): NoticeKind {
  return id >= TIMER_NOTICE_ID ? 'timer' : 'daily';
}

/** 通知を押したときに開く所。timer は、そのタイマーを動かした料理の手順。 */
export type NoticeTarget =
  | { open: 'dinner' | 'shopping'; date: string }
  | { open: 'timer'; date: string | null; dishId: string; step: number };

/** 端末に頼む通知1つ。 */
export interface DeviceNotice {
  /** 決まった番号（同じ番号で頼み直すと、置き換わる）。種類ごとの範囲は noticeKind。 */
  id: number;
  /** 知らせる時刻（ミリ秒）。 */
  at: number;
  title: string;
  body: string;
  kind: NoticeKind;
  target: NoticeTarget;
}

/** 端末の通知。どれも、この端末の中だけで出す（サーバーは使わない）。 */
export interface DeviceNotices {
  permission(): Promise<NoticePermission>;
  /** 出してよいかを、端末の確認の画面で聞く（断られたあとは、画面は出ずに denied が返るだけ）。 */
  ask(): Promise<NoticePermission>;
  /** その種類の予約を、list の物だけにする（ほかの予約は取り消す）。もう出ている通知は、そのまま。 */
  replace(kind: NoticeKind, list: readonly DeviceNotice[]): Promise<void>;
  /** もう出ている、その種類の通知を片づける。 */
  clear(kind: NoticeKind): Promise<void>;
  /** 時刻どおりに知らせてよいか（Android だけの決まり。iPhone と Mac は、いつも true）。 */
  exact(): Promise<boolean>;
  /** 時刻どおりに知らせるための、スマホの設定の画面を開く（Android だけ）。 */
  askExact(): Promise<void>;
  /** 端末の設定の、このアプリの通知の画面を開く（断ったあとで、出せるようにする所）。 */
  openSettings(): Promise<void>;
  /** 通知を押したとき（押してアプリが開いたときも）に呼ぶ。返した関数で、やめる。 */
  onTap(handle: (target: NoticeTarget) => void): () => void;
}

/** 予約に付けておいた行き先を読む（形が違えば null）。 */
export function readNoticeTarget(v: unknown): NoticeTarget | null {
  if (typeof v !== 'object' || v === null) return null;
  const r = v as Record<string, unknown>;
  if ((r.open === 'dinner' || r.open === 'shopping') && typeof r.date === 'string') return { open: r.open, date: r.date };
  if (r.open === 'timer' && typeof r.dishId === 'string' && typeof r.step === 'number') {
    return { open: 'timer', date: typeof r.date === 'string' ? r.date : null, dishId: r.dishId, step: r.step };
  }
  return null;
}

/** 端末に入れるアプリだけが持つ、端末の機能。 */
export interface Device {
  platform: 'android' | 'ios' | 'mac';
  /** アプリの版（「きめとくについて」に出す）。 */
  version: string;
  /**
   * サーバー（ホーム画面に置く版と同じ Netlify の関数）に頼む。path は、ホーム画面に置く版で使うページからの道（./api/parse など）。
   * アプリの画面は、サーバーとは別の場所（端末の中）で開くので、どのサーバーかは、ここで決める。届かない・時間切れのときは投げる。
   */
  request(path: string, init: DeviceRequest): Promise<DeviceReply>;
  share(title: string, text: string): Promise<ShareResult>;
  /** クリップボードに書く。書けなければ投げる。 */
  copy(text: string): Promise<void>;
  /** 画面が自動で消えないようにする（on）・元に戻す。できたかを返す。 */
  keepAwake(on: boolean): Promise<boolean>;
  /** ふるえる（料理のタイマー）。 */
  vibrate(): void;
  /** 保存した物の控え（text が null なら消した）。localStorage に書く・消すたびに呼ぶ（mirror.ts）。 */
  mirror(key: string, text: string | null): void;
  notices: DeviceNotices;
}

let current: Device | null = null;

/** 端末の機能を渡す（アプリが、画面を出す前に1回だけ呼ぶ。テストでは null で元に戻す）。 */
export function setDevice(next: Device | null): void {
  current = next;
}

/** 端末の機能。端末に入れるアプリでなければ null。 */
export function device(): Device | null {
  return current;
}

/** Mac のアプリか（広い窓では、画面を横に並べる）。 */
export function onMac(): boolean {
  return current?.platform === 'mac';
}

/**
 * 画面の文の中の「スマホ」を、いま動いている端末の呼び方にする（文は「スマホ」で書いておく）。
 * Mac のアプリ：「スマホの設定で」→「Mac の設定で」、「このスマホの中だけで」→「この Mac の中だけで」。
 */
export function forDevice(text: string): string {
  return onMac() ? text.replace(/([\p{L}ー])?スマホ/gu, (_, before?: string) => (before ? `${before} Mac ` : 'Mac ')) : text;
}

/** 共有の画面を出すボタンの名前。Mac の共有の画面には LINE が並ばないので（メールやメモが並ぶ）、そう言わない。 */
export function sendLabel(): string {
  return onMac() ? 'メールなどで送る' : 'LINE などで送る';
}

/** クリップボードに書く口（使えなければ undefined）。端末に入れるアプリでは、端末の機能で書く。 */
export function clipboard(): { writeText: (text: string) => Promise<void> } | undefined {
  const d = current;
  if (d) return { writeText: (text) => d.copy(text) };
  return typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
}

/** 文を送る共有の画面（LINE などを選べる）を出せるか。 */
export function canShareText(): boolean {
  if (current) return true;
  try {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  } catch {
    return false;
  }
}

/** 共有の画面を閉じただけ（送らなかった）か。 */
function isAbort(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError';
}

/**
 * 文を、端末の共有の画面で送る（押したときの処理の中で呼ぶ）。閉じただけなら何もしない。それ以外で送れなかったら onFail
 * （［コピー］を案内する）。
 */
export function shareText(title: string, text: string, onFail: () => void): void {
  const d = current;
  if (d) {
    d.share(title, text).then((r) => {
      if (r === 'failed') onFail();
    }, onFail);
    return;
  }
  const fail = (e: unknown) => {
    if (!isAbort(e)) onFail();
  };
  try {
    navigator.share({ title, text }).then(() => undefined, fail);
  } catch (e) {
    fail(e);
  }
}
