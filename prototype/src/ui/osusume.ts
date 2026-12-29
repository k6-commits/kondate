// 「今週のおすすめ」の画面の決まり：希望の重ね方、カードと1週間の画面に出す言い方。
// 動かすのは useOsusume.ts、描くのは components/OsusumeSheet.tsx。料理を選ぶ・確かめるのはエンジン（engine/osusume*.ts）。
import type {
  AppState,
  Catalog,
  Household,
  HouseholdSettings,
  ISODate,
  OsusumeMiss,
  OsusumePlan,
  OsusumeWish,
  PlannedMeal,
  Weekday,
} from '../engine';
import { COUNTRIES, COUNTRY_LABEL, WEEKDAY_JA, defaultOsusumeWish, findDish, formatJa, osusumeKeptDates, osusumeWeeks, portionOf, useUpChoices, weekdayOf } from '../engine';
import type { AiMiss } from './ai';
import { isRecord } from './drafts';
import { mealMinutes, plainYen } from './lib';
import { countriesText } from './world';

/** 3つの画面：希望を選ぶ → 3枚のカード → 1週間の中身。 */
export type OsusumeStep = 'wish' | 'cards' | 'week';

// ---------------------------------------------------------------------------
// 希望
// ---------------------------------------------------------------------------

/** 選び直した所だけ。ほかは、今の設定と前の答えのまま（設定を変えたら、いっしょに変わる）。 */
export type WishEdit = Partial<OsusumeWish>;

const isDate = (v: unknown): v is ISODate => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isYen = (v: unknown): boolean => v === null || (typeof v === 'number' && Number.isInteger(v) && v > 0);
const isMinutes = (v: unknown): boolean => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0);
const isWeekdays = (v: unknown): v is Weekday[] => Array.isArray(v) && v.length > 0 && v.every((x) => Number.isInteger(x) && x >= 0 && x <= 6);
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 40 && v.every((x) => typeof x === 'string');

/** 前の版から受け取った選びかけ（drafts.ts）の形を確かめる。 */
export function isWishEdit(v: unknown): v is WishEdit {
  if (!isRecord(v)) return false;
  const ok = (key: keyof OsusumeWish, fits: (x: unknown) => boolean) => v[key] === undefined || fits(v[key]);
  return (
    ok('weekStart', isDate) &&
    ok('weekdays', isWeekdays) &&
    ok('budget', isYen) &&
    ok('minutes', isMinutes) &&
    ok('countries', (x) => isTexts(x) && x.every((c) => (COUNTRIES as readonly string[]).includes(c))) &&
    ok('useUp', isTexts) &&
    ok('keepMine', (x) => typeof x === 'boolean')
  );
}

/** はじめの答えに、選び直した所を重ねる。もう決められない週（日付が進んだ）は、選び直していないことにする。 */
export function mergeWish(state: AppState, edit: WishEdit): OsusumeWish {
  const wish = { ...defaultOsusumeWish(state), ...edit };
  if (edit.weekStart === undefined || osusumeWeeks(state).some((w) => w.weekStart === edit.weekStart)) return wish;
  return { ...wish, weekStart: defaultOsusumeWish(state).weekStart };
}

/** 案を作るときの希望：順番をそろえて、画面に出ていない「使い切りたい物」（その週までもたない物など）を外す。 */
export function tidyWish(state: AppState, catalog: Catalog, wish: OsusumeWish): OsusumeWish {
  const known = new Set(wish.useUp.length > 0 ? useUpChoices(state, catalog, wish).map((x) => x.id) : []);
  return {
    ...wish,
    weekdays: [...wish.weekdays].sort((a, b) => a - b),
    countries: COUNTRIES.filter((c) => wish.countries.includes(c)),
    useUp: wish.useUp.filter((id) => known.has(id)).sort(),
  };
}

/** 同じ希望か（tidyWish を通したものどうし）。 */
export const sameWish = (a: OsusumeWish, b: OsusumeWish): boolean => wishKey(a) === wishKey(b);
const wishKey = (w: OsusumeWish) => JSON.stringify([w.weekStart, w.weekdays, w.budget, w.minutes, w.countries, w.useUp, w.keepMine]);

/** 家族と設定のしるし。案を作ったあとに変わったら、案を作り直してもらう。 */
export const homeKey = (state: AppState): string =>
  JSON.stringify({ ...state.household, members: state.household.members.map((m) => (m.body ? { ...m, body: [portionOf(m), m.body.goal] } : m)) });

/** 作る時間の言い方。 */
export function minutesText(minutes: number | null): string {
  if (minutes === null) return '時間は曜日ごと';
  return minutes === 0 ? '時間はこだわらない' : `1日 ${minutes}分まで`;
}

/** 選んだ週の、これから決める日と、自分で決めた日（keepMine なら、そのまま残す）。 */
export function wishDays(state: AppState, catalog: Catalog, wish: OsusumeWish): { open: ISODate[]; kept: ISODate[] } {
  const all = osusumeWeeks(state, wish.weekdays).find((w) => w.weekStart === wish.weekStart)?.dates ?? [];
  const kept = osusumeKeptDates(state, catalog, wish);
  return { open: wish.keepMine ? all.filter((d) => !kept.includes(d)) : all, kept };
}

/** カードの上に出す、選んだ希望（短い札）。 */
export function wishChips(state: AppState, catalog: Catalog, wish: OsusumeWish): string[] {
  const which = osusumeWeeks(state, wish.weekdays).find((w) => w.weekStart === wish.weekStart)?.which;
  const days = wishDays(state, catalog, wish).open.length;
  const used = wish.useUp.map((id) => catalog.ingredientById.get(id)?.name ?? '').filter((n) => n !== '');
  return [
    `${which === 'next' ? '来週' : '今週'} ${days}日分`,
    wish.budget === null ? '予算なし' : `予算 ${plainYen(wish.budget)}`,
    wish.countries.length === 0 ? '国はおまかせ' : countriesText(wish.countries),
    minutesText(wish.minutes),
    ...(used.length > 0 ? [`使い切り ${used.length > 2 ? `${used[0]}など${used.length}つ` : used.join('・')}`] : []),
  ];
}

/** 「12/21」。 */
export const mdText = (date: ISODate): string => formatJa(date).replace(/\(.\)$/, '');

/** 「水・木・金の3日分」。 */
export function daysText(dates: readonly ISODate[]): string {
  return `${dates.map((d) => WEEKDAY_JA[weekdayOf(d)]).join('・')}の${dates.length}日分`;
}

// ---------------------------------------------------------------------------
// カードと1週間
// ---------------------------------------------------------------------------

/** 家族が食べない物を、案ごとに確かめたことの言い方。食べない物を決めていない家族では null。 */
export function safetyText(household: Pick<Household, 'members'>, count: number): string | null {
  const all = household.members.flatMap((m) => m.exclusions);
  if (all.length === 0 || count === 0) return null;
  const what = all.some((x) => x.type === 'allergen') ? 'アレルギー' : '食べない物';
  return `${what}は${count > 1 ? `${count}つとも` : ''}確認ずみ`;
}

/** 「注意」のある日の数（銘柄で原材料が違う物を使う日・辛い料理の日など）。 */
export const cautionDays = (plan: Pick<OsusumePlan, 'meals'>): number => plan.meals.filter((m) => m.warnings.length > 0).length;

/** AI に頼んだ結果。off：頼んでいない、used：答えを使った、skipped：待たずに見た、ほかは頼めなかったわけ。 */
export type AiTurn = 'off' | 'used' | 'skipped' | Exclude<AiMiss, 'cancelled'>;

const MISS_TEXT: Readonly<Record<Exclude<AiMiss, 'cancelled'>, string>> = {
  expired: 'Claude のログインが切れているため、アプリの計算で選びました。ログインし直すと、また AI が選びます。',
  blocked: 'この画面では AI を使えないため、アプリの計算で選びました。',
  limited: 'AI が混み合っているため、アプリの計算で選びました。少し待ってから、もう一度ためせます。',
  none: 'AI の返事がなかったので、アプリの計算で選びました。',
};

const APP_CHECKS = 'アレルギーと食費は、アプリが確かめています。';

/** 3つの案の料理を、だれが選んだか。 */
export function sourceText(plans: readonly Pick<OsusumePlan, 'source' | 'title'>[], ai: AiTurn): string {
  const byAi = plans.filter((p) => p.source === 'ai');
  if (byAi.length > 0) {
    if (byAi.length === plans.length) return `料理は AI が選びました。${APP_CHECKS}`;
    const rest = plans.filter((p) => p.source !== 'ai').map((p) => `「${p.title}」`);
    return `料理は AI が選びました（${rest.join('と')}は、アプリの計算です）。${APP_CHECKS}`;
  }
  if (ai === 'used') return 'AI の案は条件に合わなかったので、アプリの計算で選びました。';
  if (ai === 'off' || ai === 'skipped') return 'アプリの計算で選びました（AI は使っていません）。';
  return MISS_TEXT[ai];
}

/** 食費の数え方の添え書き。past：もう決まっている（食べた）日の分も入っている。 */
export function costNote(extras: string | null, past: boolean): string {
  const also = [...(extras ? [extras] : []), ...(past ? ['もう過ぎた日'] : [])];
  return `食費は、献立で使う分の目安です${also.length > 0 ? `（${also.join('と')}の分も入っています）` : ''}。`;
}

/** 出せなかった案のわけ。 */
export function planMissText(miss: OsusumeMiss): string {
  if (miss.kind === 'dishes') return 'この家族に合う料理が、足りませんでした。国や時間を変えると、組めることがあります。';
  return `この予算では組めません。あと約${plainYen(miss.short)}で組めます。`;
}

/** 出せなかった案のうち、いちばん少ない予算で組めるもの。 */
export function cheapestMiss(misses: readonly OsusumeMiss[]): OsusumeMiss | null {
  const budget = misses.filter((m) => m.kind === 'budget').sort((a, b) => a.needed - b.needed);
  return budget[0] ?? null;
}

/** 1日の行の添え書き：「タイ・25分」。 */
export function dayFact(state: AppState, catalog: Catalog, meal: PlannedMeal): string {
  const minutes = mealMinutes(state, catalog, meal);
  return [...(meal.country ? [COUNTRY_LABEL[meal.country]] : []), ...(minutes > 0 ? [`${minutes}分`] : [])].join('・');
}

/** その日の主菜の名前。 */
export function mainNameOf(state: AppState, catalog: Catalog, meal: Pick<PlannedMeal, 'dishIds'>): string {
  const id = meal.dishIds[0];
  return id ? (findDish(state, catalog, id)?.name ?? id) : '';
}

/** 1日替えたときの返事：「水曜を「親子丼」に替えました。」 */
export function swapText(date: ISODate, name: string): string {
  return `${WEEKDAY_JA[weekdayOf(date)]}曜を「${name}」に替えました。`;
}

/** 替える前と比べた食費：「＋約120円」「−約80円」「同じくらい」（10円より小さい差は、同じくらい）。 */
export function yenDiffText(diff: number): string {
  const yen = Math.round(diff / 10) * 10;
  if (yen === 0) return '食費は同じくらい';
  return `${yen > 0 ? '＋' : '−'}約${plainYen(Math.abs(yen))}`;
}

/** 2つの案で、料理が違う日。 */
export function changedDays(a: Pick<OsusumePlan, 'meals'>, b: Pick<OsusumePlan, 'meals'>): ISODate[] {
  const before = new Map(a.meals.map((m) => [m.date, m.dishIds.join()]));
  return b.meals.filter((m) => before.get(m.date) !== m.dishIds.join()).map((m) => m.date);
}

/** 書いた希望を AI に頼めなかったときの、返事の続き。 */
export function askMissText(ai: AiTurn): string {
  if (ai === 'expired') return 'Claude のログインが切れているため、AI には頼めませんでした。';
  if (ai === 'blocked') return 'この画面では、AI を使えません。';
  if (ai === 'limited') return 'AI が混み合っています。少し待ってから、もう一度送れます。';
  if (ai === 'none') return 'AI の返事がありませんでした。';
  return '';
}

/** 書く欄の下に出す例（はじめの1つは、日を決めて頼む書き方。その案にある、これからの日で作る）。 */
export function askExamples(dates: readonly ISODate[], base: readonly string[]): string[] {
  const day = dates[Math.floor(dates.length / 2)];
  return [...base, ...(day ? [`${WEEKDAY_JA[weekdayOf(day)]}曜は早く作れるもの`] : [])];
}

export const UNDONE_TEXT = '1つ前の献立に戻しました。';
export const NOTHING_TO_UNDO_TEXT = 'まだ何も替えていないので、戻す所はありません。';
/** 作った案が、今の家族や献立に合わなくなったとき（家族と設定を変えた・日付が進んだ など）。why：そのわけ。 */
export const staleText = (why: string | null): string => `${why ?? '家族か献立が変わりました'}。もう一度、案を作ってください。`;
export const FAILED_TEXT = '案を作れませんでした。もう一度ためしてください。';

/** 予算・曜日・時間は、決めたときに家族の設定に入る（エンジンの decideOsusume）。 */
export const SAVED_NOTE = '1週間を決めると、曜日・予算・時間は「家族と設定」にも入ります。';

/** 「いつもの設定」から始めるときと、前の答えがあるときの、はじめのひとこと。 */
export function leadText(state: Pick<AppState, 'osusume'>): string {
  return state.osusume
    ? '前の答えを入れてあります。同じでよければ、そのまま下のボタンを押してください。'
    : '「家族と設定」の答えを入れてあります。変えたい所だけ、選び直してください。';
}

/** 食事が夕食だけでないときの、食費に入っているほかの食事（エンジンの cost.extras があるときだけ）。 */
export function extrasIn(plans: readonly Pick<OsusumePlan, 'cost'>[], settings: Pick<HouseholdSettings, 'meals' | 'lunchStyle'>, label: (s: Pick<HouseholdSettings, 'meals' | 'lunchStyle'>) => string): string | null {
  return plans.some((p) => p.cost.extras > 0) ? label(settings) : null;
}
