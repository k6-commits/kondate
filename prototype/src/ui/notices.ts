// スマホの通知（スマホアプリだけ）の中身：今日の夕食・買い物の日・料理のタイマーを、いつ・どんな文で出すか。
//
// 通知は、このスマホの中だけで予約する（サーバーは使わない）。アプリを閉じているあいだは献立を直せないので、2週間先までの
// 献立を、アプリを毎日開いたときと同じ計算（advanceDay）で先に作っておき、その日の分をまとめて予約する。献立や設定が変わる
// たびに、予約し直す。ここは計算だけで、端末に頼むのは useNotices.ts。
import type { AppState, Catalog, ISODate, PlannedMeal } from '../engine';
import { addDays, advanceDay, listCost, mealLine, thawText, yenText } from '../engine';
import type { DeviceNotice } from '../device';
import { TIMER_NOTICE_ID } from '../device';
import type { CookTimer } from './cook';
import { eatersOf, leftCount, nobodyEats } from './lib';

/** 通知の設定（画面の覚え書きに入れる）。まだ決めていなければ、覚え書きにない（はじめの1回だけ、受け取るかを聞く）。 */
export interface NoticePrefs {
  /** 今日の夕食（夕食を作る日の夕方）。 */
  dinner: boolean;
  /** 知らせる時刻（日本時間の 'HH:MM'）。 */
  dinnerAt: string;
  /** 買い物の日（その朝）。 */
  shopping: boolean;
  shoppingAt: string;
  /** 料理のタイマー（ほかのアプリを開いているあいだ）。 */
  timer: boolean;
}

export const NOTICE_DEFAULTS: NoticePrefs = { dinner: true, dinnerAt: '16:00', shopping: true, shoppingAt: '08:00', timer: true };

/** 何日先まで予約しておくか。このあいだアプリを一度も開かなければ、通知は止まる。 */
export const NOTICE_DAYS = 14;

/**
 * アプリを開いているあいだは、時間になるこの長さだけ前に、タイマーの通知を取り消す（アプリの音で知らせるので、二重に鳴らさない）。
 */
export const TIMER_LEAD_MS = 3000;

/** 通知の番号（スマホの中で決まった番号。同じ番号で頼み直すと、置き換わる）。タイマーは TIMER_NOTICE_ID から。 */
const DINNER_ID = 1_000_000;
const SHOPPING_ID = 2_000_000;

/** 1970年からの日数（日付ごとに決まった番号にするため）。 */
const dayNumber = (date: ISODate): number => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 'HH:MM' の形か。 */
export function isNoticeTime(v: unknown): v is string {
  return typeof v === 'string' && TIME.test(v);
}

/** 覚え書きから読む（形が違う項目は、はじめの設定にする）。設定そのものがなければ undefined（まだ決めていない）。 */
export function readNoticePrefs(v: unknown): NoticePrefs | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  const flag = (key: 'dinner' | 'shopping' | 'timer') => (typeof r[key] === 'boolean' ? r[key] : NOTICE_DEFAULTS[key]);
  const time = (key: 'dinnerAt' | 'shoppingAt') => (isNoticeTime(r[key]) ? r[key] : NOTICE_DEFAULTS[key]);
  return { dinner: flag('dinner'), dinnerAt: time('dinnerAt'), shopping: flag('shopping'), shoppingAt: time('shoppingAt'), timer: flag('timer') };
}

/** その日の、日本時間のその時刻（ミリ秒）。 */
export function noticeAt(date: ISODate, time: string): number {
  return Date.parse(`${date}T${time}:00+09:00`);
}

/** 食べる時間を決めている人が、その日の夕食を食べ終わる時刻（早い順。「ママは20時まで」）。 */
function untilText(state: AppState, meal: PlannedMeal): string | null {
  const ends = new Map<number, string[]>();
  for (const { nickname, body } of eatersOf(state, meal)) {
    if (!body?.window) continue;
    const end = body.window.start + body.window.hours;
    ends.set(end, [...(ends.get(end) ?? []), nickname]);
  }
  const lines = [...ends].sort(([a], [b]) => a - b).map(([end, names]) => `${names.join('・')}は${end}時まで`);
  return lines.length > 0 ? lines.join('、') : null;
}

/** その日（state.today）の通知。過ぎた時刻の分は出さない。 */
function noticesOfDay(state: AppState, catalog: Catalog, prefs: NoticePrefs, now: number): DeviceNotice[] {
  const date = state.today;
  const out: DeviceNotice[] = [];
  const list = prefs.shopping ? state.shopping.find((l) => l.date === date) : undefined;
  const left = list ? leftCount(state, list) : 0;
  if (list && left > 0) {
    // 金額は、まだ何もチェックしていないときだけ言う（リスト全体の合計なので、残りの分とは合わない）。
    const cost = left === list.items.length ? listCost(list, catalog).yen : 0;
    out.push({
      id: SHOPPING_ID + dayNumber(date),
      at: noticeAt(date, prefs.shoppingAt),
      title: '今日は買い物の日',
      body: `買う物は${left}品${cost > 0 ? `、目安は${yenText(cost)}` : ''}です。`,
      kind: 'daily',
      target: { open: 'shopping', date },
    });
  }
  if (prefs.dinner) {
    const cooks = (d: ISODate) => state.meals.find((m) => m.date === d && m.status === 'planned' && m.dishIds.length > 0 && !nobodyEats(state, m));
    const meal = cooks(date);
    // 冷凍の食材を使う日の前の日の連絡は、有料版だけ（トークに届く配信と同じ）。夕食を作らない日でも知らせる。
    const next = state.household.settings.plan === 'paid' ? cooks(addDays(date, 1)) : undefined;
    const thaw = next ? thawText(state, catalog, next) : null;
    const until = meal ? untilText(state, meal) : null;
    if (meal || thaw) {
      out.push({
        id: DINNER_ID + dayNumber(date),
        at: noticeAt(date, prefs.dinnerAt),
        title: meal ? '今日の夕食' : '明日の準備',
        body: [meal ? mealLine(state, catalog, meal) : null, until, thaw].filter((line) => line !== null).join('\n'),
        kind: 'daily',
        target: { open: 'dinner', date: meal ? date : addDays(date, 1) },
      });
    }
  }
  return out.filter((n) => n.at > now);
}

/**
 * 今日から NOTICE_DAYS 日分の通知を、1日分ずつ作る（1日進めるたびに少し計算するので、画面の合間に少しずつ進められるように）。
 * 先の日は、アプリを毎日開いて、何も変えなかったときの献立と買い物リスト。
 */
export function* noticesByDay(state: AppState, catalog: Catalog, prefs: NoticePrefs, now: number): Generator<DeviceNotice[], void> {
  if (!prefs.dinner && !prefs.shopping) return;
  let s = state;
  for (let i = 0; i < NOTICE_DAYS; i++) {
    if (i > 0) s = advanceDay(s, catalog).state;
    yield noticesOfDay(s, catalog, prefs, now);
  }
}

/** 今日から NOTICE_DAYS 日分の通知すべて。 */
export function dailyNotices(state: AppState, catalog: Catalog, prefs: NoticePrefs, now: number): DeviceNotice[] {
  return [...noticesByDay(state, catalog, prefs, now)].flat();
}

/** 動いているタイマーの通知（after より後に終わる物だけ。終わる順）。 */
export function timerNotices(timers: readonly CookTimer[], after: number): DeviceNotice[] {
  return timers
    .filter((t) => t.endsAt > after)
    .sort((a, b) => a.endsAt - b.endsAt)
    .map((t, i) => ({
      id: TIMER_NOTICE_ID + i,
      at: t.endsAt,
      title: '時間です',
      body: `${t.name}のタイマーが終わりました。`,
      kind: 'timer',
      target: { open: 'timer', date: t.date, dishId: t.dishId, step: t.step },
    }));
}
