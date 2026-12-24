// 「世界の料理」（国をえらぶ）と料理パスポートの画面の決まり：国の札に出す料理と数、選んだことの言い方、押したスタンプ。
// 描くのは components/WorldSheet.tsx と PassportSheet.tsx。
import type { AppState, Catalog, CountryId, Dish, HouseholdSettings, ISODate, WorldDays } from '../engine';
import { COUNTRIES, COUNTRY_LABEL, WORLD_DAYS, countryDishes, formatJa, passportOf, worldOf } from '../engine';
import { nobodyEats } from './lib';

/** 国の札とスタンプに出す、その国の代表の料理（札では、家族に出せなければ、出せる料理のうちの1つにする）。 */
export const COUNTRY_FACE: Readonly<Record<CountryId, string>> = {
  chu: 'gyoza',
  kr: 'sundubu_jjigae',
  it: 'carbonara',
  th: 'khao_man_gai',
  mx: 'chili_con_carne',
  in: 'butter_chicken_curry',
  vn: 'beef_pho',
};

export interface CountryChoice {
  country: CountryId;
  label: string;
  /** 札に出す料理。 */
  dish: Dish | null;
  /** 今の家族に出せる主菜のうち、近所のスーパーで買える材料だけのもの。 */
  near: Dish[];
  /** 大きめの店で買う材料のものも入れたとき（near も入っている）。 */
  large: Dish[];
}

/** 国の札（決まった順）。 */
export function countryChoices(state: AppState, catalog: Catalog): CountryChoice[] {
  return COUNTRIES.map((country) => {
    const near = countryDishes(state, catalog, country, { access: 'near' });
    const large = countryDishes(state, catalog, country, { access: 'large' });
    // 代表の料理が家族に合わなければ、データの順でいちばん前の、合う料理（日によって札の料理が変わらないように）。
    const pool = new Set((near.length > 0 ? near : large).map((d) => d.id));
    const face = COUNTRY_FACE[country];
    const id = pool.size === 0 || pool.has(face) ? face : catalog.dishes.find((d) => pool.has(d.id))?.id;
    return { country, label: COUNTRY_LABEL[country], dish: catalog.dishById.get(id ?? face) ?? null, near, large };
  });
}

/** 名前の（…）をとった、短い料理の名前（札・タブ・タイマーに出す）。 */
export function shortDishName(name: string): string {
  return name.replace(/（.*?）/g, '') || name;
}

/** 国の名前を並べる：「タイとベトナム」「タイ・インド・ベトナム」、4つからは「タイなど4か国」。 */
export function countriesText(countries: readonly CountryId[]): string {
  const names = countries.map((c) => COUNTRY_LABEL[c]);
  if (names.length === 2) return names.join('と');
  return names.length <= 3 ? names.join('・') : `${names[0]}など${names.length}か国`;
}

/** 今の選び方：「週に1日・タイとベトナム」「1週間ぜんぶ・おまかせ」。使っていなければ null。 */
export function worldText(settings: Pick<HouseholdSettings, 'world'>): string | null {
  const world = worldOf(settings);
  if (!world) return null;
  const days = WORLD_DAYS.find((x) => x.days === world.days)?.label ?? '';
  return `${days}・${world.countries.length > 0 ? countriesText(world.countries) : 'おまかせ'}`;
}

/** 選んだ国の料理が、国の料理の日の数より少ないときの断り。足りていれば null。 */
export function fewDishesNote(
  counts: readonly { country: CountryId; count: number }[],
  picked: readonly CountryId[],
  days: WorldDays,
  settings: Pick<HouseholdSettings, 'dinnerWeekdays' | 'rakuPerWeek'>,
): string | null {
  const total = counts.filter((c) => picked.length === 0 || picked.includes(c.country)).reduce((a, c) => a + c.count, 0);
  if (total === 0) return '今の家族に出せる料理が、見つかりませんでした。';
  const need = days === 7 ? Math.max(0, settings.dinnerWeekdays.length - settings.rakuPerWeek) : days;
  if (total >= need) return null;
  return `${picked.length > 0 ? `${countriesText(picked)}の` : ''}料理は${total}品なので、ほかの日はいつもの料理になります。`;
}

/** これから先の、国の料理の日（みんな外で食べる日は除く）。 */
export function countryDays(state: AppState): { date: ISODate; country: CountryId }[] {
  return state.meals
    .filter((m) => m.date >= state.today && m.status === 'planned' && !!m.country && !nobodyEats(state, m))
    .map((m) => ({ date: m.date, country: m.country! }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** ［この国で献立を組む］を押したあとの知らせ。どの日がどの国になったかを言う。 */
export function worldToast(after: AppState): string {
  const days = countryDays(after);
  if (days.length === 0) return '今の献立には入れられる日がないので、次の週の献立から入れます。';
  const shown = days.slice(0, 3).map((d) => `${formatJa(d.date)}は${COUNTRY_LABEL[d.country]}`);
  return days.length > 3 ? `${shown.join('、')}など、${days.length}日を国の料理にしました。` : `${shown.join('、')}の料理にしました。`;
}

/** スタンプの日付（'12/5'）。 */
export function stampDate(date: ISODate): string {
  return formatJa(date).replace(/\(.\)$/, '');
}

/** スタンプの傾き（度）。国ごとに決まった向きにする（開くたびに変わらないように）。 */
export const STAMP_TILT: Readonly<Record<CountryId, number>> = { chu: -7, kr: 5, it: -4, th: 6, mx: -5, in: 4, vn: -6 };

/** 新しく押したスタンプの国（作った記録の前と後を比べる）。 */
export function newStamps(before: AppState, after: AppState, catalog: Catalog): CountryId[] {
  if (before.history === after.history) return [];
  const had = new Set(passportOf(before, catalog).stamps.map((s) => s.country));
  return passportOf(after, catalog)
    .stamps.map((s) => s.country)
    .filter((c) => !had.has(c));
}

/** スタンプを押したときの知らせ。 */
export function stampToast(countries: readonly CountryId[], after: AppState, catalog: Catalog): string {
  const { missing } = passportOf(after, catalog);
  const rest = missing.length > 0 ? `あと${missing.length}か国で、世界一周です。` : '世界一周しました。';
  return `料理パスポートに、${countriesText(countries)}のスタンプを押しました。${rest}`;
}
