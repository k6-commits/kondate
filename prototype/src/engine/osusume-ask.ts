// 「今週のおすすめ」：書いてもらった希望で、案を直す（「もっとさっぱり」「魚を増やして」「水曜は早く作れるもの」）。
// 言葉を読むのは osusume-words.ts。ここは、読んだ希望に近づくように、案の日を1日ずつ替えていき、したことを短く返事する。
//
// - 替えるのは、これから決める日だけ（自分で決めた日・みんな外で食べる日は替えない。そのときは、そう返事する）。
// - アレルギー・旬・7日以内の同じ主菜・予算は、ほかの案と同じに守る（希望のために、ゆるめない）。
// - できなかったときは、理由を正直に返事する（アレルギー、旬、予算など）。
import type { AppState, Catalog, Dish, Genre, ISODate, PlannedMeal } from './types';
import { COUNTRIES } from './types';
import { weekdayOf } from './dates';
import { seedFrom } from './rng';
import { everyoneOut, findDishIn, isFavorite, sortMeals } from './context';
import { isAllowed } from './safety';
import { spiceOf, worldCountries } from './settings';
import { dishCost, weekCost, yenText } from './cost';
import type { Slot, Tune } from './planner';
import {
  allowedOn,
  constraintsForDate,
  fitsAccess,
  inSeason,
  isSafeOn,
  makeEnv,
  makeSlot,
  nearestGap,
  passes,
  pickSides,
  rankRaku,
  scoreMain,
} from './planner';
import { uniq } from './util';
import type { AskTalk, AskWant, Topic, WishKit } from './osusume-words';
import { contains, matches, readAsk, wantName } from './osusume-words';
import { lightness, vegetableGrams } from './traits';
import type { OsusumeFrame, OsusumePlan, OsusumeWish } from './osusume';
import { checkOsusumePlan, osusumeInternals, osusumeOptions } from './osusume';

const { frameOf, planOf, withMeals, themedState, tuneOf, kitOf, likingOf, wantsOf, sameTopic, dayMeal, themePlan, isMiss } = osusumeInternals;

export interface OsusumeAnswer {
  /** 直した案。直すことがなかった・直せなかったときは null。 */
  plan: OsusumePlan | null;
  /** 返事（画面にそのまま出す）。 */
  reply: string;
  /** 料理が替わった日。 */
  changed: ISODate[];
  /** 「元に戻して」と書かれた（1つ前の案に戻すのは、画面のほう）。 */
  undo: boolean;
  /** 何のことか読み取れなかった（AI が使えれば、画面は AI に聞く。osusume-ai.ts）。 */
  unread: boolean;
}

/** 希望の書き方の例（画面のボタンにも使う）。 */
export const ASK_EXAMPLES: readonly string[] = ['もっとさっぱり', '魚を増やして', '野菜を増やして', 'もっと安く'];

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------
// 1日を数える
// ---------------------------------------------------------------------------

interface Day {
  date: ISODate;
  dishes: Dish[];
  /** 作る時間（分。mealMinutes と同じ数え方）。 */
  minutes: number;
  /** 大人1人分の材料費（円）。 */
  yen: number;
  /** さっぱり度（−1〜1。主菜を重く見る）。 */
  light: number;
  /** 野菜の量（1人分の g）。 */
  vegetables: number;
}

type Traits = { yen: number; light: number; vegetables: number };
/** 料理ごとの数（同じ料理を、何度も数え直さない）。 */
const traitsMemo = new WeakMap<WishKit, Map<string, Traits>>();

function traitsOf(kit: WishKit, d: Dish): Traits {
  let memo = traitsMemo.get(kit);
  if (!memo) traitsMemo.set(kit, (memo = new Map()));
  let v = memo.get(d.id);
  if (!v) {
    v = {
      yen: dishCost(d, kit.household, kit.catalog) ?? 0,
      light: lightness(d, kit.household, kit.catalog),
      vegetables: vegetableGrams(d, kit.household, kit.catalog),
    };
    memo.set(d.id, v);
  }
  return v;
}

function dayOf(kit: WishKit, date: ISODate, dishes: Dish[]): Day {
  const all = dishes.map((d) => traitsOf(kit, d));
  const rest = all.slice(1);
  return {
    date,
    dishes,
    minutes: dishes.length === 0 ? 0 : Math.max(...dishes.map((d) => d.minutes)) + 5 * (dishes.length - 1),
    yen: sum(all.map((x) => x.yen)),
    light: rest.length === 0 ? (all[0]?.light ?? 0) : all[0].light * 0.8 + (sum(rest.map((x) => x.light)) / rest.length) * 0.2,
    vegetables: sum(all.map((x) => x.vegetables)),
  };
}

/** 1日の全体で比べる希望：大きいほど希望に近い値、替えたとわかる差、もう十分な値。 */
interface Scale {
  of: (d: Day) => number;
  step: number;
  enough: number;
}

function scaleOf(t: Topic): Scale | null {
  switch (t.kind) {
    case 'light':
      return t.key === 'heavy' ? { of: (d) => -d.light, step: 0.25, enough: 0.35 } : { of: (d) => d.light, step: 0.25, enough: 0.4 };
    case 'vegetables':
      return { of: (d) => d.vegetables, step: 40, enough: 220 };
    case 'quick':
      return { of: (d) => -d.minutes, step: 5, enough: -(t.minutes ?? 20) };
    case 'cheap':
      return { of: (d) => -d.yen, step: 25, enough: -190 };
    case 'is':
      return null;
  }
}

// ---------------------------------------------------------------------------
// 希望を「あと何日か」にする
// ---------------------------------------------------------------------------

interface Goal {
  want: AskWant;
  /** 希望の名前（「さっぱりした魚の料理」）。 */
  name: string;
  /** 替えてよい日（書いてある日があれば、その日だけ）。 */
  scope: ISODate[];
  /** 希望までの、あと何日か（0 なら、かなっている）。 */
  lack: (days: ReadonlyMap<ISODate, Day>) => number;
  /** この1日が、どのくらい希望に近いか（同じように近づく替え方の中で、よいものを選ぶため）。 */
  near: (day: Day) => number;
  /** 希望に合う日か（返事に使う）。 */
  hit: (day: Day) => boolean;
  /** 主菜を選ぶときの、前もってのしぼり込み（合う料理がなければ、その日は替えられない）。null は、しぼらない。 */
  main: ((d: Dish) => boolean) | null;
  /** 副菜・汁物を替えるだけで近づけるか。合う副菜。 */
  side: ((d: Dish) => boolean) | null;
}

/** 減らす希望か（「2日まで」「1日でいい」も）。 */
const isLess = (w: AskWant) => w.less || !!w.days?.max;
/** 1つの料理・1つの種類の希望（「カレー」「キャベツ」）。もう入っていれば、足さない。 */
const NARROW = new Set(['curry', 'pasta', 'pot', 'grilled_fish', 'stewed_fish', 'feast', 'slow', 'new', 'cheese', 'beans', 'seaweed', 'stock', 'bento']);
const isNarrow = (w: AskWant) => w.topics.some((t) => NARROW.has(t.key) || t.key.startsWith('dish:') || t.key.startsWith('ing:'));

/** alone：増やしてほしい物が1つだけ（2つ以上なら、1つずつの増やし方を小さくする）。 */
function goalOf(kit: WishKit, want: AskWant, before: ReadonlyMap<ISODate, Day>, alone = true): Goal {
  const all = [...before.keys()];
  const scope = want.dates.length > 0 ? all.filter((d) => want.dates.includes(d)) : all;
  const base = { want, name: wantName(want), scope };
  const count = (days: ReadonlyMap<ISODate, Day>, f: (d: Day) => boolean) => scope.filter((d) => f(days.get(d)!)).length;
  const single = want.topics.length === 1 ? want.topics[0] : null;
  const scale = single && !want.less ? scaleOf(single) : null;

  // さっぱり・野菜・時間・食費：1日の全体で比べて、足りない日を替える。
  if (scale && single) {
    const { of, step, enough } = scale;
    const good = (d: Day) => of(d) >= enough;
    const better = (d: Day) => good(d) || of(d) >= of(before.get(d.date)!) + step;
    const poor = scope.length - count(before, good);
    const every = want.dates.length > 0 || want.everyday || single.minutes !== undefined;
    let need = every ? poor : want.most ? Math.ceil(scope.length * 0.6) : Math.max(1, Math.round(scope.length / 3));
    // 「2日は早く作れるものに」：もう十分な日も数える。
    if (want.days && !every) need = want.days.more ? want.days.count : Math.max(0, want.days.count - (scope.length - poor));
    // 食費は、もう安い日でも、頼まれたらもっと下げてみる。
    const target = Math.min(single.kind === 'cheap' ? scope.length : poor, need);
    const improved = (days: ReadonlyMap<ISODate, Day>) =>
      count(days, (d) => (single.kind === 'cheap' ? of(d) >= of(before.get(d.date)!) + step : !good(before.get(d.date)!) && better(d)));
    return {
      ...base,
      lack: (days) => Math.max(0, target - improved(days)),
      near: (d) => Math.min(4, Math.max(-4, (of(d) - of(before.get(d.date)!)) / step)) * 1.5,
      hit: good,
      main: null,
      side: single.kind === 'vegetables' || single.kind === 'cheap' ? () => true : null,
    };
  }

  const sides = want.topics.every((t) => t.side) || want.sideOnly;
  // 減らす。
  if (isLess(want)) {
    const bad = want.none ? (d: Dish) => contains(want, d, kit) : (d: Dish) => matches(want, d, kit);
    const hit = (d: Day) => d.dishes.some((x, i) => (i === 0 || want.none || sides) && bad(x));
    const now = count(before, hit);
    const allowed = want.none || want.dates.length > 0 || want.everyday ? 0 : want.days ? (want.less && !want.days.max ? Math.max(0, now - want.days.count) : want.days.count) : Math.floor(now / 2);
    return {
      ...base,
      lack: (days) => Math.max(0, count(days, hit) - allowed),
      near: () => 0,
      hit,
      main: (d) => !bad(d),
      side: sides || want.none ? (d) => !bad(d) : null,
    };
  }

  // 増やす・入れる。
  const within = want.topics.find((t) => t.minutes !== undefined)?.minutes;
  const fits = (d: Dish) => matches(want, d, kit);
  const hit = (d: Day) =>
    d.dishes.some((x, i) => (want.sideOnly ? i > 0 || x.role === 'side' || x.role === 'soup' : i === 0 || sides) && fits(x)) && (within === undefined || d.minutes <= within);
  const now = count(before, hit);
  const n = scope.length;
  let target: number;
  if (want.dates.length > 0 || want.everyday) target = n;
  else if (want.days) target = want.days.more ? now + want.days.count : want.days.count;
  else if (want.most) target = Math.max(now, Math.ceil(n * 0.6));
  else if (isNarrow(want)) target = want.more ? now + 1 : Math.max(1, now);
  else target = now + (alone && n >= 5 && now <= 1 ? 2 : 1);
  target = Math.min(n, target);
  return {
    ...base,
    lack: (days) => Math.max(0, target - count(days, hit)),
    near: (d) => 4 * Math.max(0, ...d.dishes.map((x) => Math.min(...want.topics.map((t) => t.fit(x, kit))))),
    hit,
    main: want.sideOnly ? () => false : fits,
    side: sides ? fits : null,
  };
}

// ---------------------------------------------------------------------------
// 替え方をさがす
// ---------------------------------------------------------------------------

interface Work {
  f: OsusumeFrame;
  kit: WishKit;
  plan: OsusumePlan;
  tune: Tune;
  goals: Goal[];
  /** 前に書いてもらった希望（まだ生きているもの）。 */
  old: Goal[];
  /** 名前を出して頼まれた国・ジャンル（好みで「出さない」にしていても、出してよい）。 */
  asked: Set<Genre>;
  meals: PlannedMeal[];
  days: Map<ISODate, Day>;
  total: number;
}

interface Option {
  date: ISODate;
  dishes: Dish[];
  day: Day;
  /** 案としてのよさの、いまとの差。 */
  diff: number;
}

const dishesOf = (f: OsusumeFrame, m: PlannedMeal) => m.dishIds.map((id) => findDishIn(f.state.household, f.catalog, id)).filter((d): d is Dish => !!d);
const lackOf = (goals: readonly Goal[], days: ReadonlyMap<ISODate, Day>) => goals.map((g) => g.lack(days));
const withDay = (days: ReadonlyMap<ISODate, Day>, day: Day) => new Map(days).set(day.date, day);

/** 料理の魚の種類（さば缶も、さば）。 */
const fishOf = (kit: WishKit, d: Dish) =>
  d.protein !== 'fish' ? [] : d.ingredients.map((i) => kit.catalog.ingredientById.get(i.ingredientId)).filter((i) => i?.kind === 'fish').map((i) => i!.id.replace(/_can$/, ''));

/** 頼まれた国・ジャンル（「タイ料理を増やして」「ガパオが食べたい」）。 */
function askedGenres(f: OsusumeFrame, wants: readonly AskWant[]): Set<Genre> {
  const out = new Set<Genre>();
  const plus = wants.filter((w) => !w.less).flatMap((w) => w.topics);
  for (const t of plus) {
    if (t.key === 'world' || t.key === 'genre:eth') COUNTRIES.forEach((c) => out.add(c));
    if (t.key.startsWith('genre:')) out.add(t.key.slice(6) as Genre);
    if (t.key.startsWith('dish:')) for (const id of t.key.slice(5).split(',')) out.add(findDishIn(f.state.household, f.catalog, id)?.genre ?? 'other');
  }
  return out;
}

/** その日を替える候補（よさそうな順にしぼってから、副菜まで付ける）。 */
function optionsOn(w: Work, date: ISODate): Option[] {
  const { f, plan, kit } = w;
  const meal = w.meals.find((m) => m.date === date)!;
  const state: AppState = { ...themedState(f, plan.theme), meals: withMeals(f, w.meals).meals };
  const env = makeEnv(state, f.catalog, new Set([date]), seedFrom(`ask|${date}`), w.tune);
  const slot = makeSlot(env, date, meal.absentMemberIds);
  const cons = constraintsForDate(env, date);
  const world = plan.theme === 'world' && env.world ? new Set<Genre>(worldCountries(env.world)) : null;
  const slotOf = (d: Dish): Slot => (w.asked.has(d.genre) || world?.has(d.genre) || d.genre === meal.country ? { ...slot, genre: d.genre } : slot);
  const others = [...env.byDate].filter(([x]) => f.dates.includes(x)).map(([, v]) => v.dishes[0]);
  const fishes = new Set(others.flatMap((x) => (x ? fishOf(kit, x) : [])));
  /** 世界めぐりの週は、国の料理のまま、同じ国が重ならないように。ほかの案の国の料理の日も、なるべくそのまま。同じ魚は、続けない。 */
  const place = (d: Dish) => {
    const again = fishOf(kit, d).some((x) => fishes.has(x)) ? -5 : 0;
    if (w.asked.has(d.genre)) return again;
    if (world) return again + (!world.has(d.genre) ? -8 : others.some((x) => x?.genre === d.genre) ? -2 : 0);
    return again + (meal.country && d.genre !== meal.country ? -3 : 0);
  };
  const now = w.days.get(date)!;
  const head = now.dishes[0];
  const limit = state.household.settings.maxMinutes[weekdayOf(date)] ?? 0;
  const named = w.goals.some((g) => g.want.dates.includes(date));
  // 自分で⇄を押して替えた日は、なるべくそのまま。
  const own = (meal.changedBy === 'user' && !named ? -4 : 0);
  const forbidden = [...w.goals, ...w.old].filter((g) => g.want.none && (g.want.dates.length === 0 || g.want.dates.includes(date)));
  const banned = (d: Dish) => forbidden.some((g) => contains(g.want, d, kit));
  const badSides = env.sides.filter((d) => banned(d) || w.goals.some((g) => g.want.less && g.scope.includes(date) && matches(g.want, d, kit))).map((d) => d.id);
  const start = sum(lackOf(w.goals, w.days));
  const closer = (day: Day) => start - sum(lackOf(w.goals, withDay(w.days, day)));
  const gain = (day: Day) => 100 * closer(day) + sum(w.goals.filter((g) => g.scope.includes(date)).map((g) => g.near(day)));

  const out: Option[] = [];
  const add = (dishes: Dish[], diff: number) => out.push({ date, dishes, day: dayOf(kit, date, dishes), diff: diff + own });
  const scoreNow = head ? (head.role === 'raku' ? 0 : scoreMain(env, slotOf(head), head).score + place(head)) : -20;
  const plus = w.goals.filter((g) => !g.want.less && g.main && g.scope.includes(date));

  // 主菜を替えるのは、主菜が希望にかかわるときだけ（副菜を直せばよい日は、主菜をそのままにする）。
  const useful = (d: Dish) =>
    w.goals.some((g) => g.scope.includes(date) && !g.want.sideOnly && (!g.main || (isLess(g.want) ? !head || (!g.main(head) && g.main(d)) : g.main(d))));
  const keptSides = now.dishes.slice(1).filter((d) => !badSides.includes(d.id));
  // 点数を数える前に、希望に近づかない料理を外す（副菜は、いまのままとして見る）。
  const helps = (d: Dish) => d.id !== head?.id && !banned(d) && useful(d) && closer(dayOf(kit, date, [d, ...keptSides])) > 0;
  const mains = env.mains
    // 作る時間の上限をこえる料理は、名前や種類を出して頼まれたときだけ。
    .filter((d) => helps(d) && (limit <= 0 || d.minutes <= Math.max(limit, now.minutes) || plus.some((g) => g.main!(d))) && passes(env, slotOf(d), d, 3, cons))
    .map((d) => ({ d, s: scoreMain(env, slotOf(d), d).score + place(d) }))
    .map((x) => ({ ...x, v: gain(dayOf(kit, date, [x.d, ...keptSides])) + x.s }))
    .sort((a, b) => b.v - a.v);
  const penalty = meal.kind === 'raku' ? (named ? -3 : -30) : 0;
  for (const { d, s } of mains.slice(0, 7)) add([d, ...pickSides(env, slotOf(d), d, false, badSides).sides], s - scoreNow + penalty);
  // ラクする日は、ラクな料理の中で替える。ふつうの日でも、頼まれた料理がラクな料理にあれば使う。
  if (env.rakus.some((d) => helps(d) && (meal.kind === 'raku' || plus.some((g) => g.main!(d))))) {
    const raku = rankRaku(env, slot).filter((r) => helps(r.dish) && (nearestGap(env, r.dish.id, date) ?? 99) > 2);
    for (const r of raku.slice(0, 8)) {
      add([r.dish, ...pickSides(env, slot, r.dish, true, badSides).sides], (meal.kind === 'raku' ? Math.min(0, r.score / 4) : -6) + place(r.dish));
    }
  }

  // 主菜はそのままで、副菜・汁物だけを替える。
  const sideGoals = w.goals.filter((g) => g.side && g.scope.includes(date));
  if (head && sideGoals.length > 0) {
    const isRaku = meal.kind === 'raku';
    const mainSlot = slotOf(head);
    const place1 = (d: Dish) => env.tune?.side?.(d, head, date, env) ?? 0;
    const rest = now.dishes.slice(1);
    // 同じ副菜を、週に2回にはしない。
    const elsewhere = new Set([...env.byDate].filter(([x]) => f.dates.includes(x)).flatMap(([, v]) => v.dishes.map((d) => d.id)));
    const pool = env.sides.filter((d) => !rest.includes(d) && !elsewhere.has(d.id) && !badSides.includes(d.id) && sideGoals.some((g) => g.side!(d)) && allowedOn(env, d, mainSlot));
    const found = pool
      .map((d) => {
        const kept = rest.filter((x) => x.role !== d.role && !badSides.includes(x.id)).map((x) => x.id);
        const { sides } = pickSides(env, mainSlot, head, isRaku, env.sides.filter((x) => x.id !== d.id && !kept.includes(x.id)).map((x) => x.id));
        return { d, sides };
      })
      .filter(({ d, sides }) => sides.includes(d) && sides.length >= rest.filter((x) => !badSides.includes(x.id)).length)
      .map(({ sides }) => ({ sides, diff: sum(sides.map(place1)) - sum(rest.map(place1)) }))
      .map((x) => ({ ...x, v: gain(dayOf(kit, date, [head, ...x.sides])) + x.diff }))
      .sort((a, b) => b.v - a.v);
    for (const { sides, diff } of found.slice(0, 5)) add([head, ...sides], Math.min(0, diff) - 0.5);
    // 抜いてほしい副菜は、外すだけでもよい（かわりがないとき）。
    if (rest.some((d) => badSides.includes(d.id))) add([head, ...rest.filter((d) => !badSides.includes(d.id))], -3);
  }
  return out.filter((o) => {
    if (o.dishes.some(banned)) return false;
    return limit <= 0 || o.day.minutes <= Math.max(limit, now.minutes) || plus.some((g) => g.hit(o.day));
  });
}

/** いちばん希望に近づく替え方を1つ当てる。なければ false（予算だけがじゃまなら、足りない額を返す）。 */
function improve(w: Work): { done: boolean; short: number | null } {
  const { f } = w;
  const start = lackOf(w.goals, w.days);
  if (sum(start) === 0) return { done: false, short: null };
  const past = lackOf(w.old, w.days);
  const dates = f.open.filter((d) => w.days.has(d) && w.goals.some((g, i) => start[i] > 0 && g.scope.includes(d)));
  const found: { o: Option; value: number }[] = [];
  for (const date of dates) {
    for (const o of optionsOn(w, date)) {
      const days = withDay(w.days, o.day);
      const lack = lackOf(w.goals, days);
      const closer = sum(start) - sum(lack);
      if (closer <= 0 || lack.some((x, i) => x > start[i])) continue;
      // 前に書いてもらった希望から、遠ざからない。
      const worse = sum(lackOf(w.old, days).map((x, i) => Math.max(0, x - past[i])));
      const near = sum(w.goals.map((g) => (g.scope.includes(date) ? g.near(o.day) : 0)));
      found.push({ o, value: 100 * closer + near + o.diff - 12 * worse });
    }
  }
  found.sort((a, b) => b.value - a.value);
  const { budget, weekStart } = f.wish;
  let short: number | null = null;
  for (const { o } of found) {
    const meal = dayMeal(f, { ...w.plan, meals: w.meals }, o.date, o.dishes.map((d) => d.id), false);
    const meals = sortMeals([...w.meals.filter((m) => m.date !== o.date), meal]);
    const total = weekCost(withMeals(f, meals), f.catalog, weekStart).total;
    if (budget !== null && total > budget) {
      short = Math.min(short ?? Infinity, Math.ceil((total - budget) / 100) * 100);
      continue;
    }
    w.meals = meals;
    w.days = withDay(w.days, o.day);
    w.total = total;
    return { done: true, short: null };
  }
  return { done: false, short };
}

// ---------------------------------------------------------------------------
// 返事
// ---------------------------------------------------------------------------

const WD = '日月火水木金土';
const dayName = (d: ISODate) => `${WD[weekdayOf(d)]}曜`;
const daysText = (ds: readonly ISODate[]) => (ds.length <= 3 ? ds.map(dayName).join('と') : `${ds.slice(0, 2).map(dayName).join('と')}など${ds.length}日`);
const bare = (d: Dish) => d.name.replace(/[（(].*[）)]$/, '');
const isDegree = (w: AskWant) => w.topics.length === 1 && w.topics[0].kind !== 'is';

/** 返事の1文：[希望の名前, 続き]。続きが同じ文は、名前を「と」でつなぐ（「豚肉の料理と牛肉の料理をなくしました。」）。 */
type Line = [name: string, rest: string];

function joinLines(lines: readonly (Line | string)[]): string {
  const out: Line[] = [];
  for (const x of lines) {
    const [name, rest] = typeof x === 'string' ? ['', x] : x;
    if (name === '' && rest === '') continue;
    const same = out.find((l) => l[1] === rest);
    if (!same) out.push([name, rest]);
    else if (name !== '' && !same[0].split('と').includes(name)) same[0] = `${same[0]}と${name}`;
  }
  return out.map((l) => l.join('')).join('');
}

/** 希望が、もうかなっている。 */
function alreadyText(g: Goal, days: ReadonlyMap<ISODate, Day>): Line | string {
  const hits = g.scope.filter((d) => g.hit(days.get(d)!));
  const { want, name } = g;
  const on = want.dates.length > 0;
  if (isLess(want)) return hits.length > 0 ? [name, `は、${daysText(hits)}だけです。`] : [name, `は、${on ? daysText(g.scope) : 'この案'}に入っていません。`];
  if (isDegree(want)) {
    if (g.scope.length === 1) return `${dayName(g.scope[0])}は、もう${name}です${want.topics[0].kind === 'quick' ? `（${days.get(g.scope[0])!.minutes}分）` : ''}。`;
    return hits.length === g.scope.length ? `${on ? daysText(g.scope) : 'どの日'}も、もう${name}です。` : `この案は、もう${name}が中心です。`;
  }
  return hits.length === g.scope.length && hits.length > 1 && !on ? [name, 'は、もう毎日入っています。'] : [name, `は、もう${daysText(hits)}に入っています。`];
}

/** かなえられなかった理由（あてはまるものを、上から1つ）。 */
function whyNot(w: Work, g: Goal, short: number | null): Line | string {
  const { f, kit } = w;
  const { want, name } = g;
  const { household } = f.state;
  const dates = g.scope.length > 0 ? g.scope : f.open;
  const absent = (d: ISODate) => w.meals.find((m) => m.date === d)?.absentMemberIds ?? [];
  const money = short !== null ? `予算があと${yenText(short).replace('約', '')}ほどあれば、できます。` : '';
  if (isLess(want)) return [name, short !== null ? `のかわりになる料理が、予算の中にありませんでした。${money}` : 'のかわりに出せる料理が、見つかりませんでした。'];
  if (isDegree(want)) return `これ以上${name}は、${short !== null ? `予算の中にありませんでした。${money}` : '見つかりませんでした。'}`;
  const env = makeEnv({ ...themedState(f, w.plan.theme), meals: f.state.meals.filter((m) => !f.open.includes(m.date)) }, f.catalog, new Set(f.open), 0);
  const sides = want.sideOnly || want.topics.every((t) => t.side);
  const all = [...(want.sideOnly ? [] : [...env.mains, ...env.rakus]), ...(sides ? env.sides : [])].filter((d) => matches(want, d, kit));
  if (all.length === 0) return [name, 'は、まだアプリに入っていません。'];
  const season = all.filter((d) => dates.some((x) => inSeason(d, x)));
  if (season.length === 0) return [name, 'は、いまの季節の料理ではないので、出せません。'];
  const safety = season.map((d) => ({ d, r: dates.map((x) => isSafeOn(f.state, f.catalog, d, absent(x))) }));
  const safe = safety.filter(({ r }) => r.some((x) => isAllowed(x, household))).map(({ d }) => d);
  if (safe.length === 0) {
    // 「要確認」：銘柄で原材料が違う物を使うだけなら、そう言う（アレルギーに当たると決めつけない）。
    if (safety.some(({ r }) => r.some((x) => x.status === 'uncertain'))) return [name, 'は、銘柄で原材料が違う物を使うので（要確認）、アレルギーのある家族には出していません。'];
    return [name, 'は、家族のアレルギーや食べられない物に当たるので、出せません。'];
  }
  const taste = safe.filter((d) => !d.spicy || spiceOf(household.settings) !== 'mild' || isFavorite(household, d.id));
  if (taste.length === 0) return `「家族と設定」で「辛くないものだけ」を選んでいるので、${name}は出せません。`;
  const near = taste.filter((d) => fitsAccess(env, d));
  if (near.length === 0) return [name, 'は、近所のスーパーにない材料がいるので、出していません。「世界の料理」で「大きめの店も」を選ぶと、出せます。'];
  const free = near.filter((d) => d.role !== 'main' || dates.some((x) => (nearestGap(env, d.id, x) ?? 99) > 7));
  if (free.length === 0) return [name, 'は、前後7日のうちに食べるので、出せません。'];
  if (short !== null) return [name, `を入れると、予算をこえます。${money}`];
  const hits = g.scope.filter((d) => g.hit(w.days.get(d)!));
  return [name, hits.length > 0 ? `は、もう${daysText(hits)}に入っています。ほかの日に合う物は、見つかりませんでした。` : 'に替えられる日が、見つかりませんでした。'];
}

/** 希望ごとの、したこと。 */
function doneText(w: Work, g: Goal, before: ReadonlyMap<ISODate, Day>, was: { total: number; average: number }): Line | string {
  const { want, name } = g;
  const moved = g.scope.filter((d) => before.get(d)!.dishes.map((x) => x.id).join() !== w.days.get(d)!.dishes.map((x) => x.id).join());
  const on = want.dates.length > 0 ? `${daysText(moved)}を、` : '';
  if (isLess(want)) {
    const left = g.scope.filter((d) => g.hit(w.days.get(d)!)).length;
    if (want.dates.length > 0) return `${daysText(moved)}の${name}をやめました。`;
    return [name, left === 0 ? 'をなくしました。' : `を、${left}日に減らしました。`];
  }
  if (isDegree(want)) {
    const { kind } = want.topics[0];
    if (kind === 'cheap') return `食費を、${yenText(was.total)}から${yenText(w.total)}にしました。`;
    if (want.dates.length > 0) return `${on}${name}にしました。`;
    const average = averageOf(w.days);
    const time = kind === 'quick' && average < was.average ? `1日の平均は、${was.average}分から${average}分になりました。` : '';
    return g.scope.every((d) => g.hit(w.days.get(d)!)) ? `どの日も、${name}にしました。${time}` : [name, `を増やしました。${time}`];
  }
  if (want.dates.length > 0) return `${on}${name}にしました。`;
  const n0 = g.scope.filter((d) => g.hit(before.get(d)!)).length;
  const n1 = g.scope.filter((d) => g.hit(w.days.get(d)!)).length;
  return [name, n0 === 0 && n1 === 1 ? 'を入れました。' : `を、${n1}日に増やしました。`];
}

const averageOf = (days: ReadonlyMap<ISODate, Day>) => {
  const xs = [...days.values()].filter((d) => d.dishes.length > 0).map((d) => d.minutes);
  return xs.length > 0 ? Math.round(sum(xs) / xs.length) : 0;
};

/** 替わった日の料理（「火曜は「さばの塩焼き」、木曜は「鮭のムニエル」です。」）。 */
function changedText(after: ReadonlyMap<ISODate, Day>, before: ReadonlyMap<ISODate, Day>, changed: readonly ISODate[]): string {
  const parts = changed.map((d) => {
    const [a, b] = [before.get(d)!.dishes, after.get(d)!.dishes];
    if (a[0]?.id !== b[0]?.id) return `${dayName(d)}は「${b[0] ? bare(b[0]) : 'なし'}」`;
    const fresh = b.slice(1).filter((x) => !a.includes(x));
    return fresh.length > 0 ? `${dayName(d)}の副菜は「${fresh.map(bare).join('」と「')}」` : `${dayName(d)}は「${bare(b[0])}」だけ`;
  });
  if (parts.length === 0) return '';
  const lost = changed.filter((d) => before.get(d)!.dishes[0]?.role === 'raku' && after.get(d)!.dishes[0]?.role === 'main');
  return `${parts.slice(0, 3).join('、')}${parts.length > 3 ? `、ほか${parts.length - 3}日` : ''}です。${lost.length > 0 ? `${daysText(lost)}は、ラクする日ではなくなりました。` : ''}`;
}

const TALK_TEXT: Record<Exclude<AskTalk, 'undo'>, string> = {
  allergy: 'アレルギーの食べ物は、「家族と設定」でその人に登録してください。登録すると、どの案でも、かならず外します。',
  nutrition: 'ダイエットや減塩は、「家族と設定」でその人の目的を選ぶと、献立と量に入ります。ここでは「もっとさっぱり」「野菜を増やして」ができます。',
  budget: '予算は、上の「変える」で変えられます。「もっと安く」と書くと、この案を安く直します。',
  sides: '副菜や汁物の数は、「家族と設定」の「副菜の方針」で変えられます。',
  meals: 'ここで決めるのは、夕食です。朝と昼は、「家族と設定」の「食事」で選べます。',
  eatout: '家で食べない日は、この案に決めたあとで、トークに「金曜は外食」のように書いてください。',
  fine: 'よければ、下の「この1週間に決める」を押してください。',
};
const NOT_READ = 'うまく読み取れませんでした。「もっとさっぱり」「魚を増やして」「水曜は早く作れるもの」のように書いてください。';
const ALLERGY_NOTE = 'アレルギーで食べられない人がいるときは、「家族と設定」で登録してください。';

// ---------------------------------------------------------------------------
// 公開API
// ---------------------------------------------------------------------------

/** 別の料理で、同じ種類の案を組み直す（日を書いてあれば、その日だけ）。 */
function another(state: AppState, catalog: Catalog, wish: OsusumeWish, plan: OsusumePlan, f: OsusumeFrame, dates: readonly ISODate[]): OsusumeAnswer {
  const same = (reply: string): OsusumeAnswer => ({ plan: null, reply, changed: [], undo: false, unread: false });
  const wants = wantsOf(f, plan.asks);
  let next: OsusumePlan | null = null;
  if (dates.length > 0) {
    let now = plan;
    for (const date of dates.filter((d) => f.open.includes(d))) {
      const ids = osusumeOptions(state, catalog, wish, now, date)[0];
      if (ids) now = planOf(f, plan.theme, sortMeals([...now.meals.filter((m) => m.date !== date), dayMeal(f, now, date, ids, false)]), { from: now });
    }
    next = now;
  } else {
    const used = plan.meals.flatMap((m) => m.dishIds);
    const x = themePlan(f, plan.theme, new Set(used), 1 + (seedFrom(used.join()) % 997), likingOf(f, wants));
    if (!isMiss(x)) next = planOf(f, plan.theme, x.meals, { facts: x.facts, asks: plan.asks });
  }
  const changed = next ? changedDates(plan, next) : [];
  if (!next || changed.length === 0 || checkOsusumePlan(state, catalog, wish, next) !== null) return same('予算やアレルギーに合う、ほかの料理が見つかりませんでした。');
  const text = dates.length > 0 ? next.meals.filter((m) => changed.includes(m.date)).map((m) => `${dayName(m.date)}を「${bare(findDishIn(f.state.household, catalog, m.dishIds[0])!)}」`).join('、') : '別の料理';
  return { plan: next, reply: `${text}に替えました。`, changed, undo: false, unread: false };
}

const changedDates = (a: OsusumePlan, b: OsusumePlan) =>
  b.meals.filter((m) => a.meals.find((x) => x.date === m.date)?.dishIds.join() !== m.dishIds.join()).map((m) => m.date);

/**
 * 公開API：書いてもらった希望で、案を直す。直したことと、替わった日の料理を返事する。
 * 読み取れない・できないときは、案は変えず（plan が null）、どうすればよいかを返事する。
 */
export function askOsusume(state: AppState, catalog: Catalog, wish: OsusumeWish, plan: OsusumePlan, text: string): OsusumeAnswer {
  const say = (reply: string, more: { undo?: true; unread?: true } = {}): OsusumeAnswer => ({ plan: null, reply, changed: [], undo: false, unread: false, ...more });
  const f = frameOf(state, catalog, wish);
  const ask = readAsk(text, { catalog, dates: f.dates, today: state.today });
  if (ask.talk === 'undo') return say('', { undo: true });
  const outside = ask.outside.length > 0 ? `${ask.outside.join('・')}は、この案にない日です。` : '';
  const wants = ask.wants.filter((w) => w.dates.length > 0 || ask.outside.length === 0 || w.everyday);
  if (wants.length === 0) {
    if (ask.talk) return say(TALK_TEXT[ask.talk]);
    if (outside) return say(outside);
    if (ask.another) return another(state, catalog, wish, plan, f, ask.another.dates);
    return say(NOT_READ, { unread: true });
  }

  const kit = kitOf(f);
  const meals = plan.meals.filter((m) => !everyoneOut(f.state.household, m));
  const before = new Map(meals.filter((m) => f.open.includes(m.date)).map((m) => [m.date, dayOf(kit, m.date, dishesOf(f, m))]));
  const past = wantsOf(f, plan.asks).filter((w) => !wants.some((x) => sameTopic(w, x)));
  const alone = wants.filter((x) => !x.less).length <= 1;
  const goals = wants.map((x) => goalOf(kit, x, before, alone));
  const w: Work = {
    f,
    kit,
    plan,
    tune: tuneOf(f, { theme: plan.theme, costWeight: plan.theme === 'save' ? 3 : 0, salt: `ask|${plan.asks.length}`, like: likingOf(f, [...past, ...wants]) }),
    goals,
    old: past.map((x) => goalOf(kit, x, before)),
    asked: askedGenres(f, wants),
    meals: plan.meals,
    days: new Map(before),
    total: plan.cost.total,
  };
  const first = lackOf(goals, before);
  let short: number | null = null;
  for (let i = 0; i < before.size * 2; i++) {
    const r = improve(w);
    short = r.short;
    if (!r.done) break;
  }
  const last = lackOf(goals, w.days);
  const next = planOf(f, plan.theme, w.meals, { from: plan, asks: [...plan.asks, text.trim().slice(0, 100)].slice(-5) });
  const changed = changedDates(plan, next);
  const fixed = changed.length > 0 && checkOsusumePlan(state, catalog, wish, next) === null;

  const lines: (Line | string)[] = goals.map((g, i) => {
    if (g.scope.length === 0) return '';
    if (first[i] === 0) return alreadyText(g, before);
    if (!fixed || last[i] >= first[i]) return whyNot(w, g, short);
    return doneText(w, g, before, { total: plan.cost.total, average: plan.average });
  });
  if (fixed) lines.push(changedText(w.days, before, changed));
  // 自分で決めた日・みんな外で食べる日は、替えない。
  const kept = uniq(wants.flatMap((x) => x.dates)).filter((d) => !before.has(d));
  const out = kept.filter((d) => !meals.some((m) => m.date === d));
  const mine = kept.filter((d) => !out.includes(d));
  if (mine.length > 0) lines.push(`${daysText(mine)}は、自分で決めた日なので、そのままです。`);
  if (out.length > 0) lines.push(`${daysText(out)}は、みんな外で食べる日です。`);
  if (outside) lines.push(outside);
  if (ask.talk === 'allergy') lines.push(TALK_TEXT.allergy);
  else if (wants.some((x) => x.none && x.topics.some((t) => t.allergen))) lines.push(ALLERGY_NOTE);
  return { plan: fixed ? next : null, reply: joinLines(lines), changed: fixed ? changed : [], undo: false, unread: false };
}

/** AI が直した案にも使う部品（osusume-ai.ts）。 */
export const askInternals = { dayOf, dishesOf, changedText, changedDates, daysText };
