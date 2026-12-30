// 体に合わせる（パーソナル）：夕食の盛りつけ（1人ずつの大きさ・ごはんの量）と、その日に食べた量。
//
// - 料理は、家族みんなの分を1つの鍋で作り、1人ずつの大きさ（body.ts の portionOf）で分ける。
// - ごはんは、その人の夕食のめやすから、おかずの分を引いた残り。おかずが重い日は少なく、軽い日は多くなる。
// - 夕食は献立から自動で数える。ほかの食事は「いつもの」を1度選べば、ちがう日だけ直せばよい。
// - 過ぎた日は、あとで「いつもの」を変えても変わらない（body.ts の keepPast）。
import type { Body, Catalog, Dish, EatSlot, Eaten, Household, ISODate, Member, Nutrients, PlannedMeal, QuickFood } from './types';
import { eatingMembers, mealDishes } from './context';
import { extrasOn, type ExtraMeal } from './extras';
import { lunchCountOf } from './settings';
import { NO_NUTRIENTS, STAPLE_CARB, addNutrients, dishNutrients, staplesOf, timesNutrients } from './nutrition';
import { ADULT_AGE, dinnerKcal, isPersonal, keepPast, portionOf, targetOf, usualOn, windowSkipsBreakfast } from './body';

export const EAT_SLOTS: readonly EatSlot[] = ['breakfast', 'lunch', 'snack', 'dinner'];

/** 炊いたごはん 100g に使う米の g（食品成分表）。1合＝米150g。 */
export const DRY_PER_COOKED = 0.47;
const DRY_PER_GO = 150;
/** 体の情報がない人のごはん（大人1人分。中くらいの茶わん）。 */
const USUAL_RICE = 150;
/** 夕食のめやすのうち、ふつうの日にごはんがしめる割合（残りはおかず）。 */
const RICE_SHARE = 0.43;
/** ごはんの量は、その人のふつうの量の半分〜1.4倍に収める。 */
const RICE_LIMIT: [number, number] = [0.5, 1.4];

const round10 = (n: number) => Math.round(n / 10) * 10;
const between = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const cookedRice = (catalog: Catalog): Nutrients => {
  const n = catalog.ingredientById.get('rice')?.nutrition;
  return n ? timesNutrients(n, DRY_PER_COOKED / n.per) : { ...NO_NUTRIENTS, kcal: 1.6, protein: 0.03, carb: 0.37 };
};

// ---------------------------------------------------------------------------
// 盛りつけ
// ---------------------------------------------------------------------------

export interface Plate {
  member: Member;
  /** 大きさ（大人1人分を 1 とする）。 */
  portion: number;
  /** その日に作る量のうち、この人の割合（0〜1）。 */
  share: number;
  /** ごはん（炊いた物）の g。ごはんを別に盛らない日（めん・パン・まぜごはん）は null。 */
  rice: number | null;
  /** ごはんの、計算した量 g（その人が直した分をかける前。つまみの「おすすめ」の位置）。 */
  riceBase: number | null;
  /** 体に合わせて計算したか（体の情報がない人は、年齢の区分から）。 */
  personal: boolean;
  /** この人の夕食の栄養（ごはんも入れて）。 */
  nutrients: Nutrients;
}

export interface Plating {
  plates: Plate[];
  /** ごはんの合計（炊いた g）。別に盛らない日は 0。 */
  rice: number;
  /** ごはんの合計を炊くのに使う米（合。0.5 きざみで、足りなくならないように切り上げる）。 */
  go: number;
  /** ごはんが料理の材料に入っている日（カレー・丼）の、ごはんを別に盛る料理。作り方の米の量も、合計に合わせる。 */
  riceDishId: string | null;
}

/** ふつうの日のごはんの量（g）。 */
export const usualRice = (body: Body, date?: ISODate): number => round10((dinnerKcal(body, date) * RICE_SHARE) / 1.6);

/** その料理は、ごはんを別に盛るか（カレー・丼は盛る。チャーハン・リゾットは盛らない）。 */
const ricePart = (household: Household, dish: Dish): number =>
  dish.mixedRice ? 0 : (household.favorites.find((f) => f.dishId === dish.id)?.overrides ?? dish.ingredients).find((di) => di.ingredientId === 'rice')?.amount ?? 0;

/**
 * その日の夕食の盛りつけ。room：その人が、その日にあと食べられる kcal（ダイエットの人だけ。昼が多かった日は、ごはんを減らす）。
 * 家で食べる人がいない日・料理のない日は null。meal.date が過ぎた日なら、その日の大きさで分ける。
 */
export function platingOf(
  household: Household,
  catalog: Catalog,
  meal: Pick<PlannedMeal, 'dishIds' | 'swaps' | 'absentMemberIds'> & Partial<Pick<PlannedMeal, 'date'>>,
  room: (member: Member) => number = () => Infinity,
): Plating | null {
  const eaters = eatingMembers(household, meal.absentMemberIds);
  const dishes = mealDishes(household, catalog, meal);
  if (eaters.length === 0 || dishes.length === 0) return null;
  const { date } = meal;
  const total = eaters.reduce((sum, m) => sum + portionOf(m, date), 0);
  const riceDish = dishes.find((d) => ricePart(household, d) > 0) ?? null;
  const own = riceDish ? ricePart(household, riceDish) / DRY_PER_COOKED : 0;
  // 主食の入った料理（めん・パン・まぜごはん）の日は、ごはんを付けない。
  const bowl = !!riceDish || dishes.every((d) => staplesOf(catalog, d) < STAPLE_CARB);
  const perAdult = addNutrients(...dishes.map((d) => dishNutrients(household, catalog, d, d === riceDish ? 'rice' : undefined)));
  const riceEach = cookedRice(catalog);

  const plates = eaters.map((member): Plate => {
    const portion = portionOf(member, date);
    const food = timesNutrients(perAdult, portion);
    const personal = isPersonal(member);
    let base: number | null = null;
    if (bowl) {
      if (personal) {
        const body = member.body as Body;
        const usual = usualRice(body, date);
        const kcal = Math.min(dinnerKcal(body, date), body.goal === 'slim' ? room(member) : Infinity);
        base = between((kcal - food.kcal) / riceEach.kcal, usual * RICE_LIMIT[0], usual * RICE_LIMIT[1]);
      } else {
        base = (own || USUAL_RICE) * portion;
      }
    }
    const rice = base === null ? null : round10(base * (personal ? ((member.body as Body).rice ?? 1) : 1));
    return {
      member,
      portion,
      share: total > 0 ? portion / total : 0,
      rice,
      riceBase: base,
      personal,
      nutrients: rice ? addNutrients(food, timesNutrients(riceEach, rice)) : food,
    };
  });
  const rice = plates.reduce((sum, p) => sum + (p.rice ?? 0), 0);
  return { plates, rice, go: goOf(rice), riceDishId: riceDish?.id ?? null };
}

/** 炊いたごはんの g → 米の合。 */
export const goOf = (cookedG: number): number => dryToGo(cookedG * DRY_PER_COOKED);

/** 米の g → 合（0.5 きざみ。足りなくならないように切り上げるが、茶わん4分の1までの不足は気にしない）。作り方の量も、同じ数え方。 */
export const dryToGo = (g: number): number => (g > 0 ? Math.max(0.5, Math.ceil((g / DRY_PER_GO) * 2 - 0.25) / 2) : 0);

// ---------------------------------------------------------------------------
// 1日に食べた量
// ---------------------------------------------------------------------------

export interface SlotDay {
  slot: EatSlot;
  /**
   * plan＝きめとくの献立だけ／pick＝選んだ食べ物／none＝食べない／off＝食べる時間の外／unset＝まだ決めていない。
   */
  kind: 'plan' | 'pick' | 'none' | 'off' | 'unset';
  /** 選んだ食べ物（献立は 'plan'）。 */
  foods: string[];
  size?: 's' | 'l';
  /** 献立の料理（foods に 'plan' が入っているとき）。 */
  dishes: Dish[];
  nutrients: Nutrients;
  /** もう食べたか（きょうは時計で、過ぎた日はぜんぶ。きょう選んだ物は、すぐ）。 */
  done: boolean;
  /** この日だけの記録か（いつもの物でなく）。 */
  own: boolean;
}

export interface PersonDay {
  member: Member;
  date: ISODate;
  /** 1日の目安 kcal。 */
  target: number;
  slots: SlotDay[];
  /** もう食べた分。 */
  eaten: Nutrients;
  /** このあとの予定の分（夕食の献立など）。 */
  ahead: Nutrients;
  /** 夕食の盛りつけ（献立があって、この人が食べる日）。 */
  plate: Plate | null;
}

/** 「食べた物」の大きさの倍率。 */
export const SIZE_TIMES = { s: 0.7, m: 1, l: 1.5 } as const;

/** その食事を食べ終わる時刻（時計で「食べた」とみなす）。 */
export const DONE_HOUR: Record<EatSlot, number> = { breakfast: 9, lunch: 13, snack: 16, dinner: 20 };

/** 食べた物の栄養は、小さい子では、その子の大きさに合わせる（大人の1人分で書いてあるため）。 */
const childScale = (member: Member, date: ISODate): number => (member.ageBand === 'child' || member.ageBand === 'preschool' ? portionOf(member, date) : 1);

/** その人が、その食事で選べる食べ物。 */
export function quickFoodsFor(catalog: Catalog, body: Body, slot: EatSlot): QuickFood[] {
  return [...catalog.quick.values()].filter((f) => f.slots.includes(slot) && (!f.ages || (body.age >= f.ages[0] && body.age <= f.ages[1])));
}

function quickNutrients(food: QuickFood, member: Member & { body: Body }, date: ISODate): Nutrients {
  const { kcal, protein, fat, carb, fiber, salt, veg } = food;
  const n: Nutrients = { kcal, protein, fat, carb, fiber, salt, veg };
  return food.share ? timesNutrients(n, (targetOf(member.body) * food.share) / kcal) : timesNutrients(n, childScale(member, date));
}

/** きめとくの献立の、朝・昼の食事（作る日だけ）。 */
export function planFor(household: Household, catalog: Catalog, member: Member, slot: EatSlot, date: ISODate): ExtraMeal | undefined {
  if (slot !== 'breakfast' && slot !== 'lunch') return undefined;
  if (member.ageBand === 'infant') return undefined;
  return extrasOn(household, catalog, date).find((x) => (slot === 'breakfast') === (x.slot === 'breakfast'));
}

/** 決めていないとき、献立の食事を食べるとみるか：朝ごはんは家族みんな。昼は、人数が家族みんなの分あるときだけ。 */
const planByDefault = (household: Household, slot: EatSlot): boolean =>
  slot === 'breakfast' || lunchCountOf(household.settings) >= eatingMembers(household).length;

/** その日の夕食の献立（作らなかった日は、ない）。 */
export function dinnerOn(meals: readonly PlannedMeal[], date: ISODate): PlannedMeal | undefined {
  return meals.find((m) => m.date === date && m.status !== 'skipped' && m.dishIds.length > 0);
}

/** その日・その人の、1日に食べる物。hour：いまの時刻（きょうだけ使う）。 */
export function personDay(
  data: { household: Household; meals: readonly PlannedMeal[]; today: ISODate },
  catalog: Catalog,
  member: Member & { body: Body },
  date: ISODate,
  hour: number,
): PersonDay {
  const { household, meals, today } = data;
  const { body } = member;
  const passed = (slot: EatSlot) => date < today || (date === today && hour >= DONE_HOUR[slot]);
  const mine = body.log?.[date] ?? {};

  const slotDay = (slot: EatSlot, planned: { dishes: Dish[]; nutrients: Nutrients } | null, byDefault: boolean): SlotDay => {
    const own = mine[slot];
    const usual = usualOn(body, slot, date);
    // いつもの物が献立だけなのに、その日に献立がなければ、まだ決めていないとみる。
    const usable = usual && (planned || usual.foods.length === 0 || usual.foods.some((f) => f !== 'plan')) ? usual : undefined;
    const pick: Eaten | undefined = own ?? usable ?? (planned && byDefault ? { foods: ['plan'] } : undefined);
    const foods = (pick?.foods ?? []).filter((f) => (f === 'plan' ? planned : catalog.quick.has(f)));
    const size = pick?.size;
    const nutrients = foods.map((f) => (f === 'plan' ? (planned as { nutrients: Nutrients }).nutrients : quickNutrients(catalog.quick.get(f) as QuickFood, member, date)));
    const kind: SlotDay['kind'] = !pick
      ? 'unset'
      : foods.length > 0
        ? foods.every((f) => f === 'plan')
          ? 'plan'
          : 'pick'
        : !own && slot === 'breakfast' && windowSkipsBreakfast(body.window)
          ? 'off'
          : pick.foods.length > 0
            ? 'unset'
            : 'none';
    return {
      slot,
      kind,
      foods,
      ...(size ? { size } : {}),
      dishes: foods.includes('plan') && planned ? planned.dishes : [],
      // 献立の量は、その人の大きさで決まっている。おかわりした日・残した日は、［多め］［少なめ］で直す。
      nutrients: timesNutrients(addNutrients(...nutrients), SIZE_TIMES[size ?? 'm']),
      done: kind !== 'unset' && (passed(slot) || (!!own && date === today)),
      own: !!own,
    };
  };

  const extra = (slot: EatSlot): { dishes: Dish[]; nutrients: Nutrients } | null => {
    const x = planFor(household, catalog, member, slot, date);
    // 作る量（extras.ts）と同じで、その人の大きさにする（朝を食べない人は、昼も多くなる）。
    return x ? { dishes: [x.dish], nutrients: timesNutrients(dishNutrients(household, catalog, x.dish), portionOf(member, date)) } : null;
  };
  const before = (['breakfast', 'lunch', 'snack'] as const).map((slot) => slotDay(slot, extra(slot), planByDefault(household, slot)));

  const target = targetOf(body);
  // 献立の夕食を食べるか：その日の記録があれば、それで決める（なければ、家で食べる日は食べる）。
  const dinnerPlan = dinnerOn(meals, date);
  const eats = !!dinnerPlan && (mine.dinner ? mine.dinner.foods.includes('plan') : !dinnerPlan.absentMemberIds.includes(member.id));
  const meal = eats ? { ...dinnerPlan, absentMemberIds: dinnerPlan.absentMemberIds.filter((id) => id !== member.id) } : undefined;
  const used = before.reduce((sum, s) => sum + s.nutrients.kcal, 0);
  const plate = meal
    ? (platingOf(household, catalog, meal, (m) => (m.id === member.id ? target - used : Infinity))?.plates.find((p) => p.member.id === member.id) ?? null)
    : null;
  const dinner = slotDay('dinner', plate && meal ? { dishes: mealDishes(household, catalog, meal), nutrients: plate.nutrients } : null, true);
  const slots = [...before, dinner];
  return {
    member,
    date,
    target,
    slots,
    eaten: addNutrients(...slots.filter((s) => s.done).map((s) => s.nutrients)),
    ahead: addNutrients(...slots.filter((s) => !s.done).map((s) => s.nutrients)),
    plate,
  };
}

/** その日の夕食の盛りつけ（ダイエットの人は、朝・昼・間食も見て、ごはんを決める）。 */
export function platingOn(data: { household: Household; meals: readonly PlannedMeal[]; today: ISODate }, catalog: Catalog, meal: PlannedMeal): Plating | null {
  return platingOf(data.household, catalog, meal, (m) => {
    if (!isPersonal(m)) return Infinity;
    const day = personDay(data, catalog, m as Member & { body: Body }, meal.date, 0);
    return day.target - day.slots.filter((s) => s.slot !== 'dinner').reduce((sum, s) => sum + s.nutrients.kcal, 0);
  });
}

// ---------------------------------------------------------------------------
// 記録する
// ---------------------------------------------------------------------------

/**
 * 「いつもの」にできる食事か。夕食は献立から自動で数えるので、その日だけ。食べる時間に朝が入らない人の朝も、その日だけ
 * （いつもは食べないので、食べた日を記録する）。
 */
export const canBeUsual = (body: Body, slot: EatSlot): boolean => slot !== 'dinner' && !(slot === 'breakfast' && windowSkipsBreakfast(body.window));

const sameEaten = (a: Eaten, b: Eaten): boolean => a.size === b.size && a.foods.join('|') === b.foods.join('|');

/**
 * 食べた物を記録する。always：今日（today）からの「いつもの」にする（その日だけの記録は消す）。過ぎた日を見ながら「いつもの」にしたら、
 * その日の記録にもする。今日より前の日は、前の「いつもの」のまま残す。
 */
export function recordEaten(body: Body, slot: EatSlot, date: ISODate, eaten: Eaten, always: boolean, today: ISODate): Body {
  const value: Eaten = { foods: [...eaten.foods], ...(eaten.size ? { size: eaten.size } : {}) };
  const usual = always && canBeUsual(body, slot);
  const old = body.usual?.[slot];
  // 同じ物を「いつもの」にし直しても、決めた日は変えない。
  const next: Body = !usual || (old && sameEaten(old, value)) ? { ...body } : { ...keepPast(body, slot, today), usual: { ...body.usual, [slot]: { ...value, from: today } } };
  const log = { ...next.log };
  const { [slot]: _, ...rest } = log[date] ?? {};
  const on = usual ? usualOn(next, slot, date) : undefined;
  if (!on || !sameEaten(on, value)) log[date] = { ...rest, [slot]: value };
  else if (Object.keys(rest).length > 0) log[date] = rest;
  else delete log[date];
  if (Object.keys(log).length > 0) next.log = log;
  else delete next.log;
  return next;
}

/** 体重の記録を残す数。 */
const MAX_WEIGHTS = 400;

/** 体重を記録する（同じ日は書きかえる）。いちばん新しい日の体重で、必要な量を計算し直す。 */
export function recordWeight(body: Body, date: ISODate, kg: number): Body {
  const first = body.weights ?? [{ date: body.ageOn, kg: body.weightKg }];
  const weights = [...first.filter((w) => w.date !== date), { date, kg }].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-MAX_WEIGHTS);
  return { ...body, weights, weightKg: weights[weights.length - 1].kg };
}

/** 数字（kcal・体重）を出さない人か。18歳より下には、いつも出さない。 */
export const hidesNumbers = (body: Body): boolean => !!body.quiet || body.age < ADULT_AGE;
