// 料理パスポート：作った国の料理の記録（スタンプ）。別に保存せず、作った記録（history）から毎回数える。
import type { AppState, Catalog, CountryId, Dish, ISODate } from './types';
import { COUNTRIES, COUNTRY_LABEL } from './types';
import { findDishIn } from './context';
import { isCountry } from './settings';

export interface PassportStamp {
  country: CountryId;
  /** はじめて作った日（スタンプの日付）。 */
  first: ISODate;
  /** いちばん新しい、作った日。 */
  last: ISODate;
  /** 作った回数（日の数）。 */
  count: number;
  /** 作った主菜（はじめて作った順。同じ料理は1つ）。 */
  dishIds: string[];
}

export interface Passport {
  /** 押したスタンプ（はじめて作った順）。 */
  stamps: PassportStamp[];
  /** まだ作っていない国（COUNTRIES の順）。 */
  missing: CountryId[];
}

/** その日の献立が、どの国の料理か（主菜で決める。ラク日の料理と副菜では、スタンプを押さない）。 */
export function countryOfDishes(state: AppState, catalog: Catalog, dishIds: readonly string[]): { country: CountryId; dish: Dish } | null {
  for (const id of dishIds) {
    const dish = findDishIn(state.household, catalog, id);
    if (dish?.role === 'main') return isCountry(dish.genre) ? { country: dish.genre, dish } : null;
  }
  return null;
}

/** 公開API：料理パスポート。 */
export function passportOf(state: AppState, catalog: Catalog): Passport {
  const byCountry = new Map<CountryId, PassportStamp>();
  const cooked = state.history.filter((r) => r.status === 'cooked').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const r of cooked) {
    const hit = countryOfDishes(state, catalog, r.dishIds);
    if (!hit) continue;
    const st = byCountry.get(hit.country);
    if (!st) {
      byCountry.set(hit.country, { country: hit.country, first: r.date, last: r.date, count: 1, dishIds: [hit.dish.id] });
      continue;
    }
    if (r.date !== st.last) st.count += 1;
    st.last = r.date;
    if (!st.dishIds.includes(hit.dish.id)) st.dishIds.push(hit.dish.id);
  }
  return {
    stamps: [...byCountry.values()].sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0)),
    missing: COUNTRIES.filter((c) => !byCountry.has(c)),
  };
}

/** 国の料理の日の理由（「タイ料理の日」）。 */
export function countryReason(country: CountryId): string {
  return `${COUNTRY_LABEL[country]}料理の日`;
}

/** 国ごとの、最後に作った日・これから作る予定の日（主菜で数える）。skip の日は数えない。 */
export function lastCountryDates(state: AppState, catalog: Catalog, skip: ReadonlySet<ISODate> = new Set()): Map<CountryId, ISODate> {
  const out = new Map<CountryId, ISODate>();
  const see = (date: ISODate, dishIds: readonly string[]) => {
    if (skip.has(date)) return;
    const hit = countryOfDishes(state, catalog, dishIds);
    if (hit && (out.get(hit.country) ?? '') < date) out.set(hit.country, date);
  };
  for (const r of state.history) if (r.status === 'cooked') see(r.date, r.dishIds);
  for (const m of state.meals) if (m.status !== 'skipped') see(m.date, m.dishIds);
  return out;
}
