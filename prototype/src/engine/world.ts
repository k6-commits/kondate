// 「国をえらぶ」の画面と料理パスポートのための、国ごとの料理（今の家族に出せるもの）と、次のスタンプ。
import type { AppState, Catalog, CountryId, Dish, ISODate, WorldSettings } from './types';
import { DEFAULT_WORLD, worldOf } from './settings';
import { allDishes, eatingMembers, everyoneOut, findDishIn } from './context';
import { allowedOn, makeEnv, makeSlot, mealExtras, nearestGap, scoreMain } from './planner';
import { countryOfDishes, lastCountryDates, passportOf } from './passport';
import { dayForDish } from './replan';
import { seedFrom } from './rng';

/**
 * 公開API：その国の主菜のうち、今の家族に出せるもの（安全・旬・辛さ・買いやすさで選ぶ。合う順）。
 * date：その日に出すとして（なければ今日）。access：選んでいる途中の「買うお店」（なければ、今の設定。なければ近所のスーパー）。
 * fresh：7日以内に食べた・食べる予定の料理を除く。
 */
export function countryDishes(
  state: AppState,
  catalog: Catalog,
  country: CountryId,
  opts: { date?: ISODate; access?: WorldSettings['access']; fresh?: boolean } = {},
): Dish[] {
  const date = opts.date ?? state.today;
  const { household } = state;
  const world = { ...(worldOf(household.settings) ?? DEFAULT_WORLD), ...(opts.access ? { access: opts.access } : {}) };
  const s: AppState = { ...state, household: { ...household, settings: { ...household.settings, world } } };
  const env = makeEnv(s, catalog, new Set(), seedFrom(`${household.id}${date}${country}`));
  const slot = makeSlot(env, date, [], country);
  return allDishes(s.household, catalog)
    .filter((d) => d.role === 'main' && d.genre === country && allowedOn(env, d, slot))
    .filter((d) => {
      const gap = opts.fresh ? nearestGap(env, d.id, date) : null;
      return gap === null || gap > 7;
    })
    .map((d) => scoreMain(env, slot, d))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.dish);
}

/** 公開API：その料理を献立に入れるなら、どの日か（applyAction の plan_dish と同じ選び方）。入れられる日がなければ null。 */
export function planDishDate(state: AppState, catalog: Catalog, dishId: string): ISODate | null {
  const dish = findDishIn(state.household, catalog, dishId);
  return dish?.role === 'main' ? (dayForDish(state, catalog, dish)?.date ?? null) : null;
}

/** 公開API：献立に入れる前に見せる、その料理の注意（要確認の食材・はちみつ・辛さ。献立の warnings と同じ文）。 */
export function dishWarnings(state: AppState, catalog: Catalog, dishId: string): string[] {
  const dish = findDishIn(state.household, catalog, dishId);
  if (!dish) return [];
  const env = makeEnv(state, catalog, new Set(), 0);
  return mealExtras(env, state.today, [dish], eatingMembers(state.household)).warnings;
}

/** 次のスタンプ：もう献立に入っている国の料理（date つき）か、すすめる料理（date なし）。 */
export interface NextStamp {
  country: CountryId;
  dish: Dish;
  date?: ISODate;
}

/**
 * 公開API：料理パスポートの「つぎは」。まだスタンプのない国の料理がこれからの献立にあれば、その日。なければ、まだスタンプのない国
 * （選んでいる国を先に）、すべてそろっていれば、長く作っていない国の料理をすすめる。出せる料理がなければ null。
 */
export function nextStamp(state: AppState, catalog: Catalog): NextStamp | null {
  const { missing } = passportOf(state, catalog);
  for (const m of state.meals) {
    if (m.date < state.today || m.status !== 'planned' || everyoneOut(state.household, m)) continue;
    const hit = countryOfDishes(state, catalog, m.dishIds);
    if (hit && missing.includes(hit.country)) return { ...hit, date: m.date };
  }
  const chosen = worldOf(state.household.settings)?.countries ?? [];
  const last = lastCountryDates(state, catalog);
  const order =
    missing.length > 0
      ? [...missing.filter((c) => chosen.includes(c)), ...missing.filter((c) => !chosen.includes(c))]
      : [...last.entries()].sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)).map(([c]) => c);
  for (const country of order) {
    const dish = countryDishes(state, catalog, country, { fresh: true })[0];
    if (dish) return { country, dish };
  }
  return null;
}
