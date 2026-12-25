// 「今週のおすすめ」：1週間の献立の案を3つ作り、家族は1つ選ぶだけにする（DESIGN.md「今週のおすすめ」）。
//
// - 料理を選ぶのは、ここの計算か、AI（osusume-ai.ts）。AI が選んだ料理も、ここに通してから見せる。
// - アレルギー・旬・同じ料理の重なり・食費の合計・日持ち・副菜と日の並べ方は、いつもここで決める（AI に任せない）。
// - 希望（予算・国・時間・使い切りたい物）は OsusumeWish。案を選ぶまで、家族の設定や献立は変えない（decideOsusume で保存する）。
//
// どの関数も、渡された state を書き換えない。同じ state・希望なら、同じ案になる（乱数は salt から作る）。
import type {
  AppState,
  Catalog,
  CountryId,
  Dish,
  HouseholdSettings,
  ISODate,
  Ingredient,
  OsusumeMemory,
  OsusumeTheme,
  PlannedMeal,
  StepResult,
  Weekday,
  WorldSettings,
} from './types';
import { COUNTRIES, COUNTRY_LABEL } from './types';
import { addDays, diffDays, formatJa, weekStartOf, weekdayOf } from './dates';
import { seedFrom } from './rng';
import {
  allDishes,
  dinnerDatesOfWeek,
  everyoneOut,
  findDishIn,
  ingredientsOf,
  isExtraDinner,
  isFavorite,
  isNewDish,
  mealDishes,
  mealOn,
  servingsFor,
  sortMeals,
} from './context';
import { isAllowed } from './safety';
import { budgetOf, cookTimeOf, isCountry, withCookTime, withDinnerWeekdays, worldCountries, worldOf } from './settings';
import type { WeekCost } from './cost';
import { dishCost, listCost, weekCost, yenText } from './cost';
import type { PlanEnv, Tune } from './planner';
import {
  RAKU_FALLBACK_WARNING,
  allowedOn,
  alternativesFor,
  inSeason,
  ingredientsAtLeast,
  isSafeOn,
  makeEnv,
  makeSlot,
  planWeek,
  rebuildMeal,
  stockState,
} from './planner';
import { buildShoppingLists } from './shopping';
import { mealMinutes } from './text';
import { addBotMessage, addUserMessage, chatIds, clone, newBotMessages, uniq } from './util';
import { addWeekMessage } from './messages';
import { dropProposalsFor, refreshShopping, shortageText } from './replan';
import type { AskWant, WishKit } from './osusume-words';
import { likes, readAsk } from './osusume-words';

// ---------------------------------------------------------------------------
// 型
// ---------------------------------------------------------------------------

/** 家族の希望（「今週のおすすめ」のはじめの画面で選ぶ）。 */
export interface OsusumeWish {
  /** 決める週の月曜。 */
  weekStart: ISODate;
  /** 献立を作る曜日。 */
  weekdays: Weekday[];
  /** 1週間の食費の予算（円）。null は、決めない。 */
  budget: number | null;
  /** 1日の作る時間の上限（分）。0 は、こだわらない。null は、今の曜日ごとの設定のまま。 */
  minutes: number | null;
  /** 食べたい国。空なら、おまかせ。 */
  countries: CountryId[];
  /** 使い切りたい食材の id（家にある物として数える）。 */
  useUp: string[];
  /** 自分で決めた日（自分で替えた日・特売で替えた日）を、そのまま残すか。 */
  keepMine: boolean;
}

/** 1週間の案（カード1枚）。 */
export interface OsusumePlan {
  theme: OsusumeTheme;
  title: string;
  /** 題名の横の小さな札（「6か国」）。 */
  badge: string | null;
  /** 選んだ理由（1〜2つ。実際の献立から作るので、いつも本当のこと）。 */
  reasons: string[];
  /** 料理を選んだのは、アプリの計算か、AI か。 */
  source: 'rules' | 'ai';
  /** 案の日（日付の順）。前から決まっている日（自分で決めた日・みんな外で食べる日）も入る。 */
  meals: PlannedMeal[];
  /** その週の食費の目安。「今週の献立」の画面と同じ数え方（献立で使う分。もう食べた日の分もふくむ）。 */
  cost: WeekCost;
  /** 1日に作る時間の平均（分）。 */
  average: number;
  /** いちばん長くかかる日の時間（分）。 */
  longest: number;
  /** 希望の時間をこえる日。 */
  over: ISODate[];
  /** この案に書いてもらった希望（古い順）。このあと1日替えるとき・また直すときも、なるべく合わせる。 */
  asks: string[];
}

/** 出せなかった案。 */
export interface OsusumeMiss {
  theme: OsusumeTheme;
  title: string;
  /** budget：予算の中で組めない／dishes：選んだ国に、この家族・この週に出せる料理がない。 */
  kind: 'budget' | 'dishes';
  /** この予算なら組める額（100円単位。kind が budget のとき）。 */
  needed: number;
  /** 今の予算に足りない額（kind が budget のとき）。 */
  short: number;
}

export interface OsusumeResult {
  /** 見せる案（アレルギーを確かめた、予算の中のものだけ）。並びは OSUSUME_THEMES の順。 */
  plans: OsusumePlan[];
  misses: OsusumeMiss[];
}

/** カードの並び。 */
export const OSUSUME_THEMES: readonly OsusumeTheme[] = ['world', 'save', 'quick'];

// ---------------------------------------------------------------------------
// はじめの答え
// ---------------------------------------------------------------------------

/** 前に決めたときの答え（形が違えば、ないものとして読む）。 */
export function osusumeMemory(state: Pick<AppState, 'osusume'>): OsusumeMemory | null {
  const m = state.osusume;
  if (!m || typeof m !== 'object') return null;
  const countries = Array.isArray(m.countries) ? COUNTRIES.filter((c) => m.countries.includes(c)) : [];
  return OSUSUME_THEMES.includes(m.theme as OsusumeTheme) ? { countries, theme: m.theme } : { countries };
}

export interface OsusumeWeek {
  weekStart: ISODate;
  which: 'this' | 'next';
  /** これから決められる日（まだ作っていない、献立の曜日の日。みんな外で食べる日を除く）。 */
  dates: ISODate[];
}

/** その週で、これから決められる最初の日。今日の分をもう作った（作らなかった）あとなら、明日から。 */
function openFrom(state: AppState, weekStart: ISODate): ISODate {
  if (weekStart > state.today) return weekStart;
  const today = mealOn(state, state.today);
  return today && (today.status === 'cooked' || today.status === 'skipped') ? addDays(state.today, 1) : state.today;
}

/** 決められる週（今週の残りと、来週）。 */
export function osusumeWeeks(state: AppState, weekdays: readonly Weekday[] = state.household.settings.dinnerWeekdays): OsusumeWeek[] {
  const now = weekStartOf(state.today);
  const settings = { ...state.household.settings, dinnerWeekdays: [...weekdays] };
  return (['this', 'next'] as const).map((which) => {
    const weekStart = which === 'this' ? now : addDays(now, 7);
    const from = openFrom(state, weekStart);
    const dates = dinnerDatesOfWeek(settings, weekStart).filter((d) => {
      const m = mealOn(state, d);
      return d >= from && !(m && everyoneOut(state.household, m));
    });
    return { weekStart, which, dates };
  });
}

/** はじめに入れておく答え：今の設定と、前に決めたときの国。今週の残りが3日より少なければ、来週を選んでおく。 */
export function defaultOsusumeWish(state: AppState): OsusumeWish {
  const { settings } = state.household;
  const [now, next] = osusumeWeeks(state);
  return {
    weekStart: now.dates.length >= 3 || next.dates.length === 0 ? now.weekStart : next.weekStart,
    weekdays: [...settings.dinnerWeekdays],
    budget: budgetOf(settings),
    minutes: cookTimeOf(settings),
    countries: [...(osusumeMemory(state)?.countries ?? worldOf(settings)?.countries ?? [])],
    useUp: [],
    keepMine: true,
  };
}

/** 家に残りやすい食材（在庫の記録がなくても、「使い切りたい物」に出す。右ほど、出番が少ない）。 */
const OFTEN_LEFT: readonly string[] = [
  'cabbage', 'onion', 'carrot', 'potato', 'egg', 'tofu_firm', 'daikon', 'chinese_cabbage', 'bean_sprouts', 'eggplant', 'green_pepper',
  'tomato', 'spinach', 'shimeji', 'broccoli', 'green_onion', 'pork_komagire', 'chicken_thigh', 'ground_pork',
];

export interface UseUpChoice {
  id: string;
  name: string;
  /** 在庫の記録にある物（買い物リストでチェックした物・「〇〇ある」と書いた物）。 */
  inStock: boolean;
}

/**
 * 「使い切りたい物」の選択肢。在庫の記録にある物（日持ちの短い順）を先に、そのあとに家に残りやすい物。
 * 決める週の最初の日までもたない物と、今の家族に出せる料理のどれにも使わない物は出さない。
 */
export function useUpChoices(state: AppState, catalog: Catalog, wish: OsusumeWish, count = 12): UseUpChoice[] {
  const f = frameOf(state, catalog, { ...wish, useUp: [] });
  const first = f.open[0];
  if (!first) return [];
  const env = makeEnv(f.state, catalog, new Set(f.open), 0);
  const slot = makeSlot(env, first);
  const usable = new Set<string>();
  for (const d of [...env.mains, ...env.sides]) {
    const genre = isCountry(d.genre) ? d.genre : undefined;
    if (!allowedOn(env, d, genre ? { ...slot, genre } : slot)) continue;
    for (const id of ingredientsAtLeast(env, d, 'reason').keys()) usable.add(id);
  }
  const lasts = (ing: Ingredient) => ing.shelfLifeDays >= diffDays(first, state.today);
  const out: UseUpChoice[] = [];
  const stock = state.inventory
    .filter((i) => i.level !== 'none')
    .map((i) => ({ i, ing: catalog.ingredientById.get(i.ingredientId) }))
    .filter((x): x is { i: (typeof state.inventory)[number]; ing: Ingredient } => !!x.ing && !x.ing.pantry && usable.has(x.ing.id))
    .filter(({ ing }) => stockState(env, ing, first) !== null)
    .map(({ i, ing }) => ({ ing, left: i.frozen ? 99 : ing.shelfLifeDays - diffDays(first, i.acquiredOn) }))
    .sort((a, b) => a.left - b.left);
  for (const { ing } of stock) out.push({ id: ing.id, name: ing.name, inStock: true });
  for (const id of OFTEN_LEFT) {
    const ing = catalog.ingredientById.get(id);
    if (ing && usable.has(id) && lasts(ing) && !out.some((x) => x.id === id)) out.push({ id, name: ing.name, inStock: false });
  }
  return out.slice(0, Math.max(count, stock.length));
}

// ---------------------------------------------------------------------------
// 希望を当てはめる
// ---------------------------------------------------------------------------

/** 希望を当てはめた設定（決めたときに保存する設定と同じ）。変えていない項目は、そのまま。 */
export function wishSettings(settings: HouseholdSettings, wish: OsusumeWish): HouseholdSettings {
  const same = wish.weekdays.length === settings.dinnerWeekdays.length && wish.weekdays.every((w) => settings.dinnerWeekdays.includes(w));
  let next = same || wish.weekdays.length === 0 ? settings : withDinnerWeekdays(settings, [...wish.weekdays]);
  if (wish.minutes !== null && wish.minutes !== cookTimeOf(next)) next = { ...next, maxMinutes: withCookTime(next.dinnerWeekdays, wish.minutes) };
  if (wish.budget !== budgetOf(next)) next = { ...next, weeklyBudget: wish.budget };
  return next;
}

/** 希望を当てはめた状態と、案の日。 */
interface Frame {
  catalog: Catalog;
  wish: OsusumeWish;
  /** 設定と在庫に希望を当てはめた状態（献立は、まだ前のまま。もう作らない曜日の日は外してある）。 */
  state: AppState;
  /** 案の日（献立を作る曜日の、これからの日）。 */
  dates: ISODate[];
  /** そのうち、替えない日（みんな外で食べる日・自分で決めた日）。 */
  keep: Set<ISODate>;
  /** これから決める日。 */
  open: ISODate[];
  /** 大人1人分の材料費（わからない料理は null）。 */
  costOf: (dish: Dish) => number | null;
  /** 主菜の材料費の、まん中の額。 */
  typical: number;
  isNew: (dish: Dish) => boolean;
}

/** 家にある物として数える（在庫の記録がない・切れた・日がたった物は、今日あることにする）。 */
function withStock(state: AppState, catalog: Catalog, ids: readonly string[]): AppState['inventory'] {
  const out = state.inventory.map((i) => ({ ...i }));
  for (const id of uniq([...ids])) {
    const ing = catalog.ingredientById.get(id);
    if (!ing || ing.pantry) continue;
    const it = out.find((i) => i.ingredientId === id);
    if (!it) out.push({ ingredientId: id, level: 'some', acquiredOn: state.today, frozen: false });
    else if (it.level === 'none' || (!it.frozen && diffDays(state.today, it.acquiredOn) > ing.shelfLifeDays)) {
      Object.assign(it, { level: 'some', acquiredOn: state.today, frozen: false });
    }
  }
  return out;
}

function frameOf(state: AppState, catalog: Catalog, wish: OsusumeWish): Frame {
  const settings = wishSettings(state.household.settings, wish);
  const household = { ...state.household, settings };
  const from = openFrom(state, wish.weekStart);
  const end = addDays(wish.weekStart, 6);
  const upcoming = (m: PlannedMeal) => m.date >= from && m.date <= end && m.status === 'planned';
  const next: AppState = {
    ...state,
    household,
    inventory: withStock(state, catalog, wish.useUp),
    // この週で、もう献立を作らない曜日の日は外す（献立の曜日でない日に、家族が自分で足した夕食は残す）。
    meals: state.meals.filter(
      (m) => !upcoming(m) || settings.dinnerWeekdays.includes(weekdayOf(m.date)) || isExtraDinner(state.household.settings, m),
    ),
  };
  const dates = dinnerDatesOfWeek(settings, wish.weekStart).filter((d) => d >= from);
  const keep = new Set<ISODate>();
  for (const m of next.meals) {
    if (!upcoming(m) || !dates.includes(m.date)) continue;
    if (everyoneOut(household, m) || (wish.keepMine && isMine(m) && stillFits(next, catalog, m))) keep.add(m.date);
  }
  const costs = new Map<string, number | null>();
  const costOf = (dish: Dish) => {
    let c = costs.get(dish.id);
    if (c === undefined) costs.set(dish.id, (c = dishCost(dish, household, catalog)));
    return c;
  };
  const known = allDishes(household, catalog)
    .filter((d) => d.role === 'main')
    .map(costOf)
    .filter((c): c is number => c !== null)
    .sort((a, b) => a - b);
  const news = new Map<string, boolean>();
  return {
    catalog,
    wish,
    state: next,
    dates,
    keep,
    open: dates.filter((d) => !keep.has(d)),
    costOf,
    typical: known[Math.floor(known.length / 2)] ?? 250,
    isNew: (d) => {
      let v = news.get(d.id);
      if (v === undefined) news.set(d.id, (v = isNewDish(state, d)));
      return v;
    },
  };
}

/** 家族が自分で決めた日（自分で替えた日・特売で替えた日）。 */
const isMine = (m: PlannedMeal) => m.changedBy === 'user' || m.changedBy === 'sale';

/** 決まっている日を、今の家族でもそのまま出せるか（安全と旬）。 */
function stillFits(state: AppState, catalog: Catalog, meal: PlannedMeal): boolean {
  const dishes = mealDishes(state.household, catalog, meal);
  return (
    dishes.length > 0 &&
    dishes.length === meal.dishIds.length &&
    dishes.every((d) => inSeason(d, meal.date) && isAllowed(isSafeOn(state, catalog, d, meal.absentMemberIds), state.household))
  );
}

/** 公開API：希望の週で、残せる「自分で決めた日」（「自分で決めた日は残す」を見せるかどうか）。 */
export function osusumeKeptDates(state: AppState, catalog: Catalog, wish: OsusumeWish): ISODate[] {
  const f = frameOf(state, catalog, { ...wish, keepMine: true });
  return f.state.meals.filter((m) => f.keep.has(m.date) && !everyoneOut(f.state.household, m)).map((m) => m.date);
}

/** 案の献立を入れた状態。食費・買い物・差し替えの候補は、これで数える（決めたあとの画面と同じ数になる）。 */
function withMeals(f: Frame, meals: readonly PlannedMeal[]): AppState {
  const dates = new Set([...f.dates, ...meals.map((m) => m.date)]);
  return { ...f.state, meals: sortMeals([...f.state.meals.filter((m) => !dates.has(m.date)), ...meals]) };
}

/**
 * 案の種類ごとの設定（献立を組むときだけに使う。保存しない）。
 * 世界めぐり：ラク日のほかは、ぜんぶ国の料理の日。ほかの案も、国を選んでいれば、週に1〜2日はその国の料理にする。
 * free：予算を見ない（どんなに安くしても足りないとき、「あと◯円」を、予算の額によらず同じに出すため）。
 */
function themedState(f: Frame, theme: OsusumeTheme, free = false): AppState {
  const { settings } = f.state.household;
  const own = worldOf(settings);
  const access: WorldSettings['access'] = own?.access ?? 'near';
  let world = settings.world;
  if (theme === 'world') world = { countries: f.wish.countries, days: 7, access };
  else if (f.wish.countries.length > 0) world = { countries: f.wish.countries, days: f.open.length >= 5 ? 2 : 1, access };
  let { maxMinutes } = settings;
  if (theme === 'quick') {
    maxMinutes = {};
    for (const w of settings.dinnerWeekdays) maxMinutes[w] = Math.min(settings.maxMinutes[w] ?? QUICK_MINUTES, QUICK_MINUTES);
  }
  const next: HouseholdSettings = { ...settings, maxMinutes, ...(world ? { world } : {}), ...(free ? { weeklyBudget: null } : {}) };
  return { ...f.state, household: { ...f.state.household, settings: next } };
}

/** 「早く作れる週」の主菜の時間（分）。副菜を足しても25分くらい。 */
const QUICK_MINUTES = 20;

// ---------------------------------------------------------------------------
// 料理の選び方（案の種類ごとの点数）
// ---------------------------------------------------------------------------

/** 書いてもらった希望：料理が希望に合うほど大きい（ふつうは −1〜1。「抜き」「なし」は −3）。 */
export type Liking = (dish: Dish, date: ISODate) => number;

/** 料理が希望に合うかを見るのに使うもの（osusume-words.ts）。 */
function kitOf(f: Frame): WishKit {
  return { household: f.state.household, catalog: f.catalog, isNew: f.isNew, costOf: f.costOf, typical: f.typical, month: Number(f.wish.weekStart.slice(5, 7)) };
}

/** 書いてもらった希望を、料理の点数にする。 */
function likingOf(f: Frame, wants: readonly AskWant[]): Liking | undefined {
  if (wants.length === 0) return undefined;
  const kit = kitOf(f);
  return (dish, date) =>
    wants.reduce((a, w) => a + (w.dates.length > 0 && !w.dates.includes(date) ? 0 : likes(w, dish, kit) * (w.less && w.none ? 3 : 1)), 0);
}

/** 同じことについての希望か（「魚を増やして」と「やっぱり魚は減らして」）。 */
const sameTopic = (a: AskWant, b: AskWant) =>
  a.topics.some((x) => b.topics.some((y) => x.key === y.key)) && (a.dates.length === 0 || b.dates.length === 0 || a.dates.some((d) => b.dates.includes(d)));

/** 前に書いてもらった希望（案に残してある文から読む）。同じことを書き直していたら、あとに書いたほうを使う。 */
function wantsOf(f: Frame, asks: readonly string[]): AskWant[] {
  let out: AskWant[] = [];
  for (const text of asks) {
    const now = readAsk(text, { catalog: f.catalog, dates: f.dates, today: f.state.today }).wants;
    out = [...out.filter((w) => !now.some((x) => sameTopic(w, x))), ...now];
  }
  return out;
}

interface TuneOptions {
  theme: OsusumeTheme;
  /** 食費をどのくらい重く見るか（0 は見ない。FLOOR 以上なら、とにかく安く）。 */
  costWeight: number;
  /** 早く作れることを、どのくらい重く見るか（「早く作れる週」。ふつうは 1）。 */
  hurry?: number;
  /** ほかの案に入れた料理（同じ料理ばかりの3枚にしない）。 */
  avoid?: ReadonlySet<string>;
  salt: string;
  like?: Liking;
  pins?: ReadonlyMap<ISODate, string>;
}

/** とにかく安く組むときの、食費の重さ。 */
const FLOOR = 12;

/** 主菜に付ける副菜・汁物の数（設定のとおりに付けるとき）。 */
function sidesWanted(settings: HouseholdSettings, main: Dish): number {
  if (settings.sidePolicy === 'main_only' || main.tags.includes('complete')) return 0;
  return settings.sidePolicy === 'side_and_soup' && main.role === 'main' && !main.tags.includes('soupy') ? 2 : 1;
}

/** 作る時間の上限の中で付けられる副菜・汁物の数（1品で約5分ふえる。mealMinutes と同じ数え方）。 */
const sidesInTime = (limit: number, main: Dish) => (limit > 0 ? Math.max(0, Math.floor((limit - main.minutes) / 5)) : 9);

/** 1品でも、野菜がある程度入っている料理か（副菜を付けない日は、こちらを先に選ぶ）。 */
function hasVegetables(f: Frame, dish: Dish): boolean {
  let sum = 0;
  for (const di of ingredientsOf(f.state.household, dish)) {
    if (f.catalog.ingredientById.get(di.ingredientId)?.kind === 'vegetable') sum += di.amount;
  }
  return sum >= 60;
}

/** 家にある分の量（あり＝1パック、少し＝半パック）。パックで買わない物は 0（1回使えば使い切り）。 */
function stockAmount(f: Frame, ing: Ingredient): number {
  const level = f.state.inventory.find((i) => i.ingredientId === ing.id)?.level;
  if (!ing.pack || !level || level === 'none') return 0;
  return level === 'plenty' ? ing.pack.size : ing.pack.size / 2;
}

/** 案の日の、その食材を使う量（人数をかけた量）。 */
function amountUsed(f: Frame, id: string, days: Iterable<{ date: ISODate; dishes: readonly Dish[] }>): number {
  let sum = 0;
  for (const { date, dishes } of days) {
    if (!f.dates.includes(date)) continue;
    const servings = servingsFor(f.state.household, mealOn(f.state, date)?.absentMemberIds ?? []);
    for (const d of dishes) for (const di of ingredientsOf(f.state.household, d)) if (di.ingredientId === id) sum += di.amount * servings;
  }
  return sum;
}

const daysOf = (env: PlanEnv) => [...env.byDate].map(([date, v]) => ({ date, dishes: v.dishes }));

function tuneOf(f: Frame, o: TuneOptions): Tune {
  const { settings } = f.state.household;
  const wanted = f.wish.useUp.map((id) => f.catalog.ingredientById.get(id)).filter((i): i is Ingredient => !!i && !i.pantry);
  const newCost = settings.newPerWeek <= 0 ? 3 : settings.newPerWeek === 1 ? 1 : 0;

  /** 使い切りたい物を使う料理を上げる（まだ使っていなければ大きく、足りていれば上げない。もたない日には上げない）。 */
  const useUp = (dish: Dish, date: ISODate, env: PlanEnv, first: number, more: number) => {
    let v = 0;
    if (wanted.length === 0) return v;
    // 食費を重く見るほど、使い切りも重く見る（安い料理に押されて、頼まれた物を使わない案にしない）。
    const scale = o.costWeight >= FLOOR ? 1 : 1 + o.costWeight / 6;
    const enough = ingredientsAtLeast(env, dish, 'reason');
    for (const ing of wanted) {
      if (!enough.has(ing.id) || !stockState(env, ing, date)) continue;
      const used = amountUsed(f, ing.id, daysOf(env));
      if (used <= 0) v += first * scale;
      else if (used < stockAmount(f, ing)) v += more * scale;
    }
    return v;
  };
  /** 高いほど下げ、安いほど上げる（まん中の額の何倍かの対数。いちばん安い料理ばかりにならないように、上げ方には上限がある）。 */
  const byCost = (yen: number | null, base: number) => {
    if (yen === null || o.costWeight <= 0) return 0;
    const v = -o.costWeight * Math.log2(Math.max(yen, 5) / base);
    return o.costWeight >= FLOOR ? v : Math.min(o.costWeight * 1.3, v);
  };
  /** 同じ週に、もう入れた料理か（同じ副菜を、週に2回出さない）。 */
  const already = (dish: Dish, date: ISODate, env: PlanEnv) => daysOf(env).some((d) => d.date !== date && f.dates.includes(d.date) && d.dishes.some((x) => x.id === dish.id));
  const hurry = o.hurry ?? 1;
  /** その週に、もう使うことにした食材（パックで買う物。使い回すと、買うパックが減る）。 */
  const shared = (dish: Dish, env: PlanEnv) => {
    let n = 0;
    for (const di of ingredientsOf(f.state.household, dish)) {
      const ing = f.catalog.ingredientById.get(di.ingredientId);
      if (!ing?.pack || ing.pantry) continue;
      if (daysOf(env).some((d) => f.dates.includes(d.date) && d.dishes.some((x) => x.id !== dish.id && ingredientsOf(f.state.household, x).some((y) => y.ingredientId === ing.id)))) n += 1;
    }
    return Math.min(3, n);
  };

  return {
    anyNew: true,
    ...(o.pins ? { pins: o.pins } : {}),
    maxSides: (main, date) => sidesInTime(settings.maxMinutes[weekdayOf(date)] ?? 0, main),
    main: (dish, date, env) => {
      // 同じ点の料理を、案ごとに変える。
      let v = ((seedFrom(`${dish.id}|${o.salt}`) % 1000) / 1000) * 1.5;
      if (o.avoid?.has(dish.id)) v -= 3;
      v += byCost(f.costOf(dish), f.typical);
      const limit = settings.maxMinutes[weekdayOf(date)] ?? 0;
      const wantedSides = sidesWanted(settings, dish);
      const sides = Math.min(wantedSides, sidesInTime(limit, dish));
      const time = dish.minutes + 5 * sides;
      if (limit > 0 && dish.minutes > limit) v -= 25;
      else if (sides < wantedSides) v -= sides === 0 && !hasVegetables(f, dish) ? 4 : 1;
      v += useUp(dish, date, env, 4.5, 2.5);
      if (o.theme !== 'world' && dish.role === 'main' && f.isNew(dish)) v -= newCost;
      if (o.theme === 'quick') v += hurry * (time <= 15 ? 2.5 : time <= 20 ? 1.5 : time <= 25 ? 0 : time <= 30 ? -4 : -8) - ((hurry - 1) * time) / 4;
      if (o.theme === 'save') v += 0.7 * shared(dish, env);
      // 世界めぐりは、国を先に決めるので「今週の魚の日」がない。魚・えびなどの料理を、週に1日は入れたい。
      if (o.theme === 'world' && isSea(dish) && !daysOf(env).some((d) => f.dates.includes(d.date) && d.date !== date && isSea(d.dishes[0]))) v += 1.5;
      if (o.like) v += 6 * o.like(dish, date);
      return v;
    },
    side: (dish, main, date, env) => {
      let v = ((seedFrom(`${dish.id}|${date}|${o.salt}`) % 1000) / 1000) * 0.6;
      if (o.avoid?.has(dish.id)) v -= 1;
      if (already(dish, date, env)) v -= o.costWeight >= FLOOR ? 1 : 3.5;
      v += (o.costWeight >= FLOOR ? 1 : 0.5) * byCost(f.costOf(dish), 60);
      const limit = settings.maxMinutes[weekdayOf(date)] ?? 0;
      if (limit > 0 && dish.minutes > main.minutes && dish.minutes + 5 > limit) v -= 8;
      v += useUp(dish, date, env, 3.5, 2);
      // 時間のかかる副菜・汁物（ミネストローネなど）は、早く作れる週には付けない（使い切りたい物を使うためでも）。
      if (o.theme === 'quick') v += hurry * (dish.minutes <= 5 ? 0.8 : dish.minutes <= 10 ? 0.4 : -12) - (dish.minutes > main.minutes ? hurry : 0);
      if (o.theme === 'save') v += 0.4 * shared(dish, env);
      if (o.like) v += 1.5 * o.like(dish, date);
      return v;
    },
  };
}

const isSea = (d: Dish | undefined) => d?.protein === 'fish' || d?.protein === 'seafood';

// ---------------------------------------------------------------------------
// 案を組んで、比べる
// ---------------------------------------------------------------------------

/** 献立から数えたこと（食費・時間・国・使い切り）。 */
interface Facts {
  state: AppState;
  cost: WeekCost;
  average: number;
  longest: number;
  over: ISODate[];
  /** 国の料理の日の国（日付の順）。 */
  countries: CountryId[];
  /** 使い切りたい物のうち、この案で使う物（enough：家にある分を使い切る）。 */
  useUp: { name: string; enough: boolean }[];
  /** 家で作る日（料理のある日）。 */
  cooking: PlannedMeal[];
}

function factsOf(f: Frame, meals: readonly PlannedMeal[]): Facts {
  const state = withMeals(f, meals);
  const { household } = state;
  const cooking = meals.filter((m) => m.dishIds.length > 0 && !everyoneOut(household, m));
  const minutes = cooking.map((m) => mealMinutes(state, f.catalog, m));
  const days = cooking.map((m) => ({
    date: m.date,
    dishes: m.dishIds.map((id) => findDishIn(household, f.catalog, id)).filter((d): d is Dish => !!d),
  }));
  const env = makeEnv(state, f.catalog, new Set(f.dates), 0);
  const useUp: Facts['useUp'] = [];
  for (const id of f.wish.useUp) {
    const ing = f.catalog.ingredientById.get(id);
    if (!ing) continue;
    const used = amountUsed(f, id, days.filter((d) => stockState(env, ing, d.date) !== null));
    if (used > 0) useUp.push({ name: ing.name, enough: used >= stockAmount(f, ing) - 1e-9 });
  }
  return {
    state,
    cost: weekCost(state, f.catalog, f.wish.weekStart),
    average: minutes.length > 0 ? Math.round(minutes.reduce((a, b) => a + b, 0) / minutes.length) : 0,
    longest: Math.max(0, ...minutes),
    over: cooking.filter((m, i) => {
      const limit = household.settings.maxMinutes[weekdayOf(m.date)] ?? 0;
      return limit > 0 && minutes[i] > limit;
    }).map((m) => m.date),
    countries: cooking.filter((m) => m.kind === 'normal' && m.country).map((m) => m.country!),
    useUp,
    cooking,
  };
}

/** 大人1人の夕食1食分の材料費の目安（円）。 */
function perServing(f: Frame, facts: Facts): number {
  let yen = 0;
  let servings = 0;
  for (const m of facts.cooking) {
    servings += m.servings;
    for (const id of m.dishIds) {
      const d = findDishIn(f.state.household, f.catalog, id);
      if (d) yen += (f.costOf(d) ?? 0) * m.servings;
    }
  }
  return servings > 0 ? yen / servings : 0;
}

interface Candidate {
  meals: PlannedMeal[];
  facts: Facts;
  /** 案としてのよさ（大きいほどよい）。 */
  score: number;
}

/** 案のよさ：どの案も同じ見方（料理のない日・時間・日持ち・かたより・使い切り）に、案の種類ごとの見方を足す。 */
function rate(f: Frame, theme: OsusumeTheme, meals: readonly PlannedMeal[], facts: Facts): number {
  const heads = facts.cooking.map((m) => findDishIn(f.state.household, f.catalog, m.dishIds[0]));
  let score = 0;
  score -= 30 * meals.filter((m) => m.dishIds.length === 0).length;
  score -= 6 * meals.filter((m) => m.warnings.includes(RAKU_FALLBACK_WARNING)).length;
  score -= 3 * facts.over.length;
  score -= 2 * meals.filter((m) => m.notes.some((n) => n.includes('持たないかもしれません'))).length;
  for (let i = 1; i < heads.length; i++) {
    const a = heads[i - 1];
    const b = heads[i];
    if (a && b && a.protein !== 'none' && a.protein === b.protein && diffDays(facts.cooking[i].date, facts.cooking[i - 1].date) === 1) score -= 1.5;
  }
  score += 0.7 * new Set(heads.map((d) => d?.protein)).size;
  score += 0.8 * heads.filter((d) => d && isFavorite(f.state.household, d.id)).length;
  for (const u of facts.useUp) score += u.enough ? 3 : 1.5;
  if (theme === 'save') score -= perServing(f, facts) / 20 + storeCost(f, facts.state) / Math.max(1, facts.cooking.reduce((a, m) => a + m.servings, 0)) / 60;
  if (theme === 'quick') score -= facts.average / 2 + facts.longest / 4;
  if (theme === 'world') score += 2.5 * new Set(facts.countries).size;
  return score;
}

/** 材料をパックで買うときの合計の目安（これから買う分。買い物リストの合計と同じ数え方で、この週の分だけ）。 */
function storeCost(f: Frame, state: AppState): number {
  const end = addDays(f.wish.weekStart, 6);
  const week = { ...state, meals: state.meals.filter((m) => m.date >= f.wish.weekStart && m.date <= end) };
  return buildShoppingLists(week, f.catalog).reduce((a, l) => a + listCost({ ...l, items: l.items.filter((i) => !i.checked) }, f.catalog).yen, 0);
}

/** 案の候補を、salt を変えて count 個組む。 */
function candidates(f: Frame, o: Omit<TuneOptions, 'salt'>, count: number, tag: string, free = false): Candidate[] {
  const themed = themedState(f, o.theme, free);
  const kept = f.state.meals.filter((m) => f.keep.has(m.date) && f.dates.includes(m.date));
  const out: Candidate[] = [];
  for (let i = 0; i < count; i++) {
    const salt = `osusume|${o.theme}|${tag}|${i}`;
    const fresh = f.open.length > 0 ? planWeek(themed, f.catalog, f.wish.weekStart, f.open[0], salt, f.keep, tuneOf(f, { ...o, salt })) : [];
    const meals = sortMeals([...kept, ...fresh]);
    const facts = factsOf(f, meals);
    out.push({ meals, facts, score: rate(f, o.theme, meals, facts) });
  }
  return out;
}

const best = (xs: readonly Candidate[]) => [...xs].sort((a, b) => b.score - a.score)[0] as Candidate | undefined;
const cheapest = (xs: readonly Candidate[]) => [...xs].sort((a, b) => a.facts.cost.total - b.facts.cost.total)[0] as Candidate | undefined;

const fits = (f: Frame, c: Candidate) => f.wish.budget === null || c.facts.cost.total <= f.wish.budget;

/** できるだけ安く組んだ案（予算の額によらず、いつも同じ）。「あと◯円で組めます」は、この案の額から出す。 */
function floorPlan(f: Frame, theme: OsusumeTheme): Candidate | undefined {
  return cheapest(candidates(f, { theme, costWeight: FLOOR }, 4, 'floor', true));
}

/** 100円単位に切り上げた額（この額を予算にすれば、必ず組める）。 */
const neededYen = (total: number) => Math.ceil(total / 100) * 100;

export interface OsusumeOptions {
  /** 「ほかの案を見る」の回数。変えると、別の案になる。 */
  turn?: number;
  /** なるべく使わない料理（もう見せた案の料理）。 */
  avoid?: readonly string[];
  /** 書いてもらった希望（OsusumePlan.asks）。 */
  asks?: readonly string[];
}

/** 案の種類を1つ組む。予算の中で組めなければ、足りない額を返す。 */
function themePlan(f: Frame, theme: OsusumeTheme, avoid: ReadonlySet<string>, turn: number, like?: Liking): Candidate | OsusumeMiss {
  for (const w of theme === 'save' ? [3, 6] : [0, 3, 6]) {
    // 食費を重く見るときは、ほかの案と同じ料理でも使う（予算の中に入れるほうを先にする）。
    const hit = best(candidates(f, { theme, costWeight: w, like, avoid: w >= 6 ? undefined : avoid }, 4, `${turn}|${w}`).filter((c) => fits(f, c)));
    if (hit) return hit;
  }
  const floor = floorPlan(f, theme);
  if (floor && fits(f, floor)) return floor;
  const needed = neededYen(floor?.facts.cost.total ?? 0);
  return { theme, title: titleOf(f.wish, theme), kind: 'budget', needed, short: needed - (f.wish.budget ?? 0) };
}

const isMiss = (x: Candidate | OsusumeMiss): x is OsusumeMiss => 'kind' in x;

/**
 * 公開API：3つの案（アプリの計算で選ぶ。電波や AI がなくても動く）。
 * 節約の週はいちばん安く、早く作れる週はいちばん早く作れるように、ほかの案と比べてそろえる。
 */
export function osusumePlans(state: AppState, catalog: Catalog, wish: OsusumeWish, opts: OsusumeOptions = {}): OsusumeResult {
  const f = frameOf(state, catalog, wish);
  const empty: OsusumeResult = { plans: [], misses: [] };
  if (f.open.length === 0) return empty;
  const turn = opts.turn ?? 0;
  const avoid = new Set(opts.avoid ?? []);
  const asks = [...(opts.asks ?? [])];
  const like = likingOf(f, wantsOf(f, asks));
  const made = new Map<OsusumeTheme, Candidate | OsusumeMiss>();
  // 作れる料理の少ない順ではなく、節約 → 早い → 世界の順に決め、あとの案は前の案と同じ料理を避ける。
  for (const theme of ['save', 'quick', 'world'] as const) {
    const x = themePlan(f, theme, avoid, turn, like);
    made.set(theme, x);
    if (!isMiss(x)) for (const m of x.meals) if (!f.keep.has(m.date)) for (const id of m.dishIds) avoid.add(id);
  }
  const others = (theme: OsusumeTheme) => [...made].filter(([t, x]) => t !== theme && !isMiss(x)).map(([, x]) => (x as Candidate).facts);
  /**
   * ほかの案に負けていたら、もっと早い（安い）組み方を足して、負けない中でいちばんよい案にする（それでもなければ、いちばん早い（安い）案）。
   * 組み方は、少しずつ早さ（安さ）を重くする。最後は、早さ（安さ）だけで選ぶ。
   */
  const atLeast = (theme: OsusumeTheme, value: (x: Facts) => number, tries: { costWeight: number; hurry?: number }[]) => {
    const now = made.get(theme)!;
    const goal = Math.min(...others(theme).map(value));
    if (isMiss(now) || value(now.facts) <= goal) return;
    let pool: Candidate[] = [now];
    for (const o of tries) {
      const more = candidates(f, { theme, like, ...o }, 3, `${turn}|${o.costWeight}|${o.hurry ?? 1}`).filter((c) => fits(f, c));
      const hit = best(more.filter((c) => value(c.facts) <= goal));
      if (hit) {
        made.set(theme, hit);
        return;
      }
      pool = [...pool, ...more];
    }
    made.set(theme, [...pool].sort((a, b) => value(a.facts) - value(b.facts) || b.score - a.score)[0]);
  };
  atLeast('quick', (x) => x.average, [{ costWeight: 0, hurry: 3 }, { costWeight: 3, hurry: 6 }, { costWeight: 6, hurry: 9 }, { costWeight: 6, hurry: 40 }]);
  atLeast('save', (x) => Math.round(x.cost.total / 10), [{ costWeight: 6 }, { costWeight: FLOOR }, { costWeight: 40 }]);
  const plans: OsusumePlan[] = [];
  const misses: OsusumeMiss[] = [];
  for (const theme of OSUSUME_THEMES) {
    const x = made.get(theme)!;
    if (isMiss(x)) misses.push(x);
    else if (theme === 'world' && x.facts.countries.length === 0) misses.push({ theme, title: titleOf(wish, theme), kind: 'dishes', needed: 0, short: 0 });
    else plans.push(planOf(f, theme, x.meals, { facts: x.facts, asks }));
  }
  return { plans, misses };
}

// ---------------------------------------------------------------------------
// カードの文（題名・札・理由）
// ---------------------------------------------------------------------------

/** 案の題名。国を1つか2つ選んでいれば、その国の名前にする（「タイの週」）。 */
export function titleOf(wish: Pick<OsusumeWish, 'countries'>, theme: OsusumeTheme): string {
  if (theme === 'save') return '節約の週';
  if (theme === 'quick') return '早く作れる週';
  const c = wish.countries;
  return c.length === 1 || c.length === 2 ? `${c.map((x) => COUNTRY_LABEL[x]).join('と')}の週` : '世界めぐりの週';
}

/** 「キャベツと卵」。3つより多ければ「キャベツなど4つ」。 */
function namesText(names: readonly string[]): string {
  return names.length <= 3 ? names.join('と') : `${names[0]}など${names.length}つ`;
}

function useUpText(facts: Facts): string | null {
  if (facts.useUp.length === 0) return null;
  const names = namesText(facts.useUp.map((u) => u.name));
  return facts.useUp.every((u) => u.enough) ? `${names}を使い切ります` : `${names}を使います`;
}

function worldText(facts: Facts): string {
  const days = facts.countries.length;
  const kinds = uniq(facts.countries);
  if (days === 0) return '国の料理の日は、ありません';
  const all = days === facts.cooking.length;
  // ラクする日のほかは、ぜんぶ国の料理の日か（買いやすさ・アレルギーで、出せる国の料理が足りない日もある）。
  const full = days === facts.cooking.filter((m) => m.kind === 'normal').length;
  if (kinds.length >= 6 && kinds.length === days && full) return all ? '毎日、ちがう国の料理です' : 'ラクする日のほかは、毎日ちがう国の料理です';
  const names = kinds.length <= 5 ? `${kinds.map((c) => COUNTRY_LABEL[c]).join('・')}の料理` : `${kinds.length}か国の料理`;
  return full && kinds.length > 1 ? `${names}です` : `${names}が${days}日あります`;
}

interface PlanFrom {
  facts?: Facts;
  /** AI が書いた、選んだ理由。 */
  ai?: { reason: string | null };
  /** 直す前の案（だれが選んだか・書いてもらった希望を引き継ぐ。題名と理由は、直した献立から作り直す）。 */
  from?: OsusumePlan;
  asks?: string[];
}

function planOf(f: Frame, theme: OsusumeTheme, meals: PlannedMeal[], { facts = factsOf(f, meals), ai, from, asks }: PlanFrom = {}): OsusumePlan {
  const used = useUpText(facts);
  const kinds = uniq(facts.countries).length;
  const own =
    theme === 'world'
      ? worldText(facts)
      : theme === 'quick'
        ? `どの日も${facts.longest}分以内でできます`
        : `大人1人の夕食が、1食 ${yenText(perServing(f, facts))}です`;
  // 節約の週は、使い切りを先に書く（節約のいちばんの理由なので）。
  const reasons = ai?.reason ? [ai.reason, used] : theme === 'save' ? [used, own] : [own, used];
  return {
    theme,
    title: theme === 'world' && kinds === 0 && !ai ? '希望に合わせた週' : titleOf(f.wish, theme),
    badge: theme !== 'world' || kinds < 2 ? null : facts.countries.length === facts.cooking.length ? `${facts.cooking.length}日で${kinds}か国` : `${kinds}か国`,
    reasons: reasons.filter((r): r is string => !!r),
    source: ai ? 'ai' : (from?.source ?? 'rules'),
    meals,
    cost: facts.cost,
    average: facts.average,
    longest: facts.longest,
    over: facts.over,
    asks: asks ?? from?.asks ?? [],
  };
}

/** 公開API：買い物でパックを買うときの合計の目安（案の画面で、「使う分」の食費とならべて見せる）。 */
export function osusumeStoreCost(state: AppState, catalog: Catalog, wish: OsusumeWish, plan: OsusumePlan): number {
  const f = frameOf(state, catalog, wish);
  return storeCost(f, withMeals(f, plan.meals));
}

/** 公開API：案を決めたときの状態（まだ保存しない。料理の絵や時間を、案の画面で出すため）。 */
export function osusumeState(state: AppState, catalog: Catalog, wish: OsusumeWish, plan: OsusumePlan): AppState {
  return withMeals(frameOf(state, catalog, wish), plan.meals);
}

// ---------------------------------------------------------------------------
// 1日だけ替える
// ---------------------------------------------------------------------------

/**
 * 公開API：その日の、ほかの料理（主菜と副菜の組。合う順）。予算をこえる物は出さない。早く作れる週では、早く作れる物を先に出す。
 * tried：もう見せた主菜（出さない）。
 */
export function osusumeOptions(
  state: AppState,
  catalog: Catalog,
  wish: OsusumeWish,
  plan: OsusumePlan,
  date: ISODate,
  tried: readonly string[] = [],
  count = 6,
): string[][] {
  const f = frameOf(state, catalog, wish);
  const meal = plan.meals.find((m) => m.date === date);
  if (!meal || !f.dates.includes(date) || everyoneOut(f.state.household, meal)) return [];
  const themed = { ...themedState(f, plan.theme), meals: withMeals(f, plan.meals).meals };
  const tune = tuneOf(f, { theme: plan.theme, costWeight: plan.theme === 'save' ? 3 : 0, salt: `swap|${date}`, like: likingOf(f, wantsOf(f, plan.asks)) });
  const options = alternativesFor(themed, catalog, date, count + tried.length + 6, tune).filter((ids) => !tried.includes(ids[0]) && ids[0] !== meal.dishIds[0]);
  const total = (ids: string[]) => weekCost(withMeals(f, plan.meals.map((m) => (m.date === date ? { ...m, dishIds: ids } : m))), catalog, wish.weekStart).total;
  const ok = options.filter((ids) => wish.budget === null || total(ids) <= wish.budget);
  if (plan.theme !== 'quick') return ok.slice(0, count);
  const time = (ids: string[]) => mealMinutes(f.state, catalog, { ...meal, dishIds: ids });
  const fast = ok.filter((ids) => time(ids) <= Math.max(25, plan.longest));
  return [...fast, ...ok.filter((ids) => !fast.includes(ids))].slice(0, count);
}

/** 1日の料理を入れ替えた献立（理由・注意・食材の持ち方も作り直す）。世界めぐりの週では、替えた料理の国を、その日の国にする。 */
function dayMeal(f: Frame, plan: OsusumePlan, date: ISODate, dishIds: string[], byUser: boolean): PlannedMeal {
  const themed = { ...themedState(f, plan.theme), meals: withMeals(f, plan.meals).meals };
  const world = worldOf(themed.household.settings);
  const genre = findDishIn(themed.household, f.catalog, dishIds[0])?.genre;
  const country = plan.theme === 'world' && world && genre && isCountry(genre) && worldCountries(world).includes(genre) ? genre : undefined;
  return rebuildMeal(themed, f.catalog, date, dishIds, { ...(byUser ? { changedBy: 'user' as const } : {}), ...(country ? { country } : {}) });
}

/** 公開API：1日の料理を替えた案。食費・時間・理由も数え直す。 */
export function swapOsusumeDay(state: AppState, catalog: Catalog, wish: OsusumeWish, plan: OsusumePlan, date: ISODate, dishIds: string[]): OsusumePlan {
  const f = frameOf(state, catalog, wish);
  return planOf(f, plan.theme, sortMeals([...plan.meals.filter((m) => m.date !== date), dayMeal(f, plan, date, dishIds, true)]), { from: plan });
}

// ---------------------------------------------------------------------------
// 確かめて、決める
// ---------------------------------------------------------------------------

/**
 * 公開API：案を、今の家族と献立で確かめる（見せる前と、決めるときの両方で通す）。問題があれば、その文を返す。
 * アレルギー（その日に食べる人の除外）・旬・7日以内の同じ主菜・予算・欠席の予定が、案を作ったときのままかを見る。
 */
export function checkOsusumePlan(state: AppState, catalog: Catalog, wish: OsusumeWish, plan: OsusumePlan): string | null {
  const f = frameOf(state, catalog, wish);
  const { household } = f.state;
  const dates = plan.meals.map((m) => m.date);
  if (dates.length !== f.dates.length || dates.some((d) => !f.dates.includes(d))) return '決める日が変わりました';
  const after = withMeals(f, plan.meals);
  const mains = new Map<string, ISODate[]>();
  const see = (date: ISODate, ids: readonly string[]) => {
    const head = ids[0];
    if (head && findDishIn(household, catalog, head)?.role === 'main') mains.set(head, [...(mains.get(head) ?? []), date]);
  };
  for (const r of state.history) if (r.status === 'cooked') see(r.date, r.dishIds);
  for (const m of after.meals) if (m.status !== 'skipped' && !state.history.some((r) => r.date === m.date)) see(m.date, m.dishIds);
  for (const m of plan.meals) {
    const now = mealOn(f.state, m.date);
    const absent = now?.absentMemberIds ?? [];
    if (absent.length !== m.absentMemberIds.length || absent.some((id) => !m.absentMemberIds.includes(id))) return `${formatJa(m.date)}に食べる人が変わりました`;
    if (f.keep.has(m.date)) {
      if (now && now.dishIds.join() === m.dishIds.join()) continue;
      return `${formatJa(m.date)}の献立が変わりました`;
    }
    for (const id of m.dishIds) {
      const d = findDishIn(household, catalog, id);
      if (!d) return `${formatJa(m.date)}の料理が見つかりません`;
      if (!isAllowed(isSafeOn(f.state, catalog, d, absent), household)) return `${d.name}は、家族のアレルギーなどに当たります`;
      if (!inSeason(d, m.date)) return `${d.name}は、その日の旬に合いません`;
    }
    const near = (mains.get(m.dishIds[0]) ?? []).some((d) => d !== m.date && Math.abs(diffDays(d, m.date)) <= 7);
    if (near) return `${findDishIn(household, catalog, m.dishIds[0])!.name}が、7日以内に2回入っています`;
  }
  const total = weekCost(after, catalog, wish.weekStart).total;
  if (wish.budget !== null && total > wish.budget) return '予算をこえています';
  return null;
}

/**
 * 献立を作る曜日を変えたとき、もう1つの週（今週か来週）もそろえる：作らない曜日の日を外し、足りない日を作る。
 * old（変える前の設定）で、献立の曜日でない日に家族が自分で足した夕食は、外さない。
 */
function alignOtherWeek(s: AppState, catalog: Catalog, decided: ISODate, old: AppState['household']['settings']): ISODate[] {
  const now = weekStartOf(s.today);
  const ws = decided === now ? addDays(now, 7) : now;
  const from = openFrom(s, ws);
  const inWeek = (m: PlannedMeal) => weekStartOf(m.date) === ws;
  if (!s.meals.some((m) => inWeek(m) && !isExtraDinner(old, m))) return [];
  const { dinnerWeekdays } = s.household.settings;
  const drop = s.meals
    .filter((m) => inWeek(m) && m.date >= from && m.status === 'planned' && !dinnerWeekdays.includes(weekdayOf(m.date)) && !isExtraDinner(old, m))
    .map((m) => m.date);
  if (drop.length > 0) s.meals = s.meals.filter((m) => !drop.includes(m.date));
  const fresh = planWeek(s, catalog, ws, from, `osusume${s.seq}`, new Set(s.meals.filter(inWeek).map((m) => m.date)));
  if (fresh.length > 0) s.meals = sortMeals([...s.meals, ...fresh]);
  return [...drop, ...fresh.map((m) => m.date)];
}

export interface OsusumeDecision extends StepResult {
  /** false：家族や献立が、案を作ったときから変わっていたので、決めなかった（もう一度、案を作ってもらう）。 */
  ok: boolean;
}

/**
 * 公開API：案に決める。その週の献立と買い物リストを案のとおりにし、希望の予算・作る時間・献立を作る曜日を家族の設定に、
 * 国と案の種類を次のおすすめのために保存する。トークには、ボタンを押したときと同じように「「節約の週」に決めた」と残す。
 */
export function decideOsusume(state: AppState, catalog: Catalog, wish: OsusumeWish, plan: OsusumePlan): OsusumeDecision {
  const before = chatIds(state);
  const s0 = clone(state);
  addUserMessage(s0, `「${plan.title}」に決めた`, { tap: true });
  const problem = checkOsusumePlan(state, catalog, wish, plan);
  if (problem) {
    addBotMessage(s0, `${problem}。もう一度「今週のおすすめ」を開いて、案を作り直してください。`);
    return { state: s0, replies: newBotMessages(s0, before), ok: false };
  }
  const f = frameOf(s0, catalog, wish);
  const shopBefore = s0.shopping;
  const s = clone(withMeals(f, plan.meals));
  const daysChanged = [...s.household.settings.dinnerWeekdays].sort().join() !== [...state.household.settings.dinnerWeekdays].sort().join();
  const others = daysChanged ? alignOtherWeek(s, catalog, wish.weekStart, state.household.settings) : [];
  s.osusume = { countries: [...wish.countries], theme: plan.theme };
  dropProposalsFor(s, [...f.dates, ...others]);
  refreshShopping(s, catalog);
  const mine = f.state.meals.filter((m) => f.keep.has(m.date) && !everyoneOut(s.household, m)).map((m) => m.date);
  const first = f.dates[0];
  const last = f.dates[f.dates.length - 1];
  const lines = [
    `「${plan.title}」に決めました。${first === last ? formatJa(first) : `${formatJa(first)}〜${formatJa(last)}の${f.dates.length}日分`}です。食費の目安は${yenText(plan.cost.total)}です。`,
  ];
  if (mine.length > 0) lines.push(`自分で決めた日（${mine.map(formatJa).join('・')}）は、そのままです。`);
  const short = shortageText(shopBefore, s.shopping, s.today);
  if (short) lines.push(short);
  addWeekMessage(s, catalog, wish.weekStart, { intro: lines.join('\n') });
  return { state: s, replies: newBotMessages(s, before), ok: true };
}

// ---------------------------------------------------------------------------
// ほかのファイルで使う部品（osusume-ask.ts・osusume-ai.ts）
// ---------------------------------------------------------------------------

export const osusumeInternals = {
  frameOf, factsOf, planOf, candidates, withMeals, themedState, tuneOf, rate, fits, best, cheapest, worldCountries, kitOf, likingOf, wantsOf, sameTopic,
  dayMeal, themePlan, isMiss, OFTEN_LEFT, FLOOR,
};
export type { Candidate as OsusumeCandidate, Frame as OsusumeFrame };
