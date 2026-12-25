// 「いまある物で作る」：家にある食材を選んでもらい、いま作れる料理と、あと1品買えば作れる料理を出す（DESIGN.md 3-21）。
// - 家にあると数えるのは、家族が選んだ物だけ（在庫の記録にある物は、はじめから選んでおくだけ）。調味料と米は、「切れた」と
//   言われていなければ、家にあるとみなす。
// - 量の数え方は、買い物リスト（shopping.ts の shareStock）と同じ：「ある」は1回分、「少し」は1パックの半分まで。今日からその日の
//   前までの献立で使う分は、先に引く。だから「家にある物だけで作れる」と出した料理に決めても、その日の買い物は増えない。
// - 足りない材料は、代わりの食材（DishIngredient.instead）→ なしで作る（optional）→ 買う、の順に考える。
// - 食べられるか（傷んでいないか）は判断しない。買った日が古い物を先に出し、日持ちを過ぎた物は「まだありますか」と聞くだけ。
// - 決めるまで state は変わらない。決めたときに、選んだ物を在庫に入れ、その日の献立と買い物リストを直す。
import type {
  Aisle,
  AppState,
  Catalog,
  Dish,
  DishIngredient,
  ISODate,
  Ingredient,
  InventoryItem,
  MealSwap,
  PlannedMeal,
  StepResult,
  StockLevel,
} from './types';
import { ACCESS_LABEL } from './types';
import { addDays, diffDays, formatJa, weekdayOf } from './dates';
import { everyoneOut, findDishIn, ingredientsOf, mealDishes, mealOn, servingsFor, withMealSwaps } from './context';
import { extrasOn } from './extras';
import { ingredientCost } from './cost';
import { BTN_SHOPPING, mealActions } from './messages';
import type { PlanEnv, Slot } from './planner';
import {
  allowedOn,
  fitsAccess,
  fitsTaste,
  inSeason,
  makeEnv,
  makeSlot,
  nearestGap,
  pickSides,
  rebuildMeal,
  repeatsMain,
  safetyFor,
  scoreMain,
  scoreRaku,
} from './planner';
import { amountText } from './recipe';
import { dropProposalsFor, refreshShopping, replaceMeal } from './replan';
import { seedFrom } from './rng';
import { checkDishSafetyFor, isAllowed } from './safety';
import { packCount, quantityText, releaseBought, roundAmount } from './shopping';
import { dateLabel, dayWord, namesLine, swapSentences } from './text';
import { addBotMessage, addUserMessage, chatIds, clone, compareJa, newBotMessages, uniq } from './util';

// ---------------------------------------------------------------------------
// 型
// ---------------------------------------------------------------------------

/** 家にあるかの答え。plenty：ある、some：少しだけ、none：もうない（在庫の記録にある物を外したとき）。 */
export interface FridgePick {
  ingredientId: string;
  level: StockLevel;
}

/** 選ぶ食材の札。 */
export interface FridgeFood {
  id: string;
  name: string;
  /** はじめに入れておく答え（在庫の記録にある物。作ったかどうか聞いていない夕食で使った分は、引いておく）。null は、選んでいない。 */
  level: 'plenty' | 'some' | null;
  /** 在庫の記録にある物の、買った日（「ある」と聞いた日）と、冷凍したか。日持ちを過ぎた物は old。 */
  record?: { acquiredOn: ISODate; frozen: boolean; old: boolean };
  /** この食材を家の分から使うことになっている、ほかの日。 */
  usedOn: ISODate[];
  /** 「切れた」と聞いている調味料。 */
  ranOut?: true;
  /** この食材を使える料理の数（その日に、今の家族に出せる物）。 */
  dishes: number;
}

export type FridgeGroupKey = 'stock' | 'meat' | 'dairy' | 'veg' | 'other';

export interface FridgeGroup {
  key: FridgeGroupKey;
  label: string;
  foods: FridgeFood[];
}

/** 買う物。 */
export interface FridgeNeed {
  ingredientId: string;
  name: string;
  /** 買う量（「1パック（約300g）」）。 */
  quantity: string;
  /** 値段の目安（円）。わからなければ null。 */
  yen: number | null;
  /** 近所のスーパーにないことがある物（「大きめの店で」）。 */
  note?: string;
}

export interface FridgeDish {
  dishId: string;
  name: string;
  role: 'main' | 'raku';
  /** 主菜（ラク日の料理）だけの時間。 */
  minutes: number;
  /** 家にある物のうち、この料理に使う食材（たくさん使う順）。 */
  foods: string[];
  swaps: MealSwap[];
  /** あと1品買う物。家にある物だけで作れる料理は null。 */
  buy: FridgeNeed | null;
  /** すすめる理由（「うちの定番」「豚こまを使い切るため」など）。 */
  reason: string | null;
  /** 選ぶ前に見せること（最近食べた・ほかの日の分を使う・家にないかもしれない調味料）。 */
  notices: string[];
}

/** 「何を買うとよいか」。 */
export interface FridgeBuy {
  ingredientId: string;
  name: string;
  /** これを買うと作れる料理（おすすめの順）。 */
  dishIds: string[];
  /** いちばん少なくて済む料理での、値段の目安（円）。 */
  yen: number | null;
  note?: string;
}

export interface FridgeResult {
  /** 家にある物だけで作れる料理（おすすめの順。主菜のあとに、ラクに作れる料理）。 */
  ready: FridgeDish[];
  /** あと1品買えば作れる料理（おすすめの順）。 */
  oneMore: FridgeDish[];
  /** 買うと作れる料理が増える物（増える数の多い順）。 */
  buys: FridgeBuy[];
  /** 選んだ物のうち、その日までもたないので、数えていない物の名前。 */
  tooOld: string[];
}

export interface FridgeChoice {
  date: ISODate;
  dishId: string;
  picks: readonly FridgePick[];
}

/** 選んだ料理で、その日の夕食がどうなるか（決める前に見せる）。 */
export interface FridgeMeal {
  /** 決めたときの、その日の献立。 */
  meal: PlannedMeal;
  /** 家にある物から使う食材と量（食べる人数分。副菜・汁物の分も）。insteadOf は、かわりに使うときの、もとの食材の名前。 */
  foods: { id: string; name: string; amount: string; insteadOf?: string }[];
  /** 入れずに作る物の名前。 */
  without: string[];
  buy: FridgeNeed | null;
  notices: string[];
  /** ほかの日の分が足りなくなるので、買い物リストに入れる物（その日の分を先に使う・残りは少しと答えた）。 */
  putBack: { name: string; dates: ISODate[] }[];
  /** 買わなくてよくなる物の名前。 */
  saved: string[];
}

export interface FridgeDecision extends StepResult {
  /** false：家族や献立が変わっていたので、決めなかった（もう一度選んでもらう）。 */
  ok: boolean;
}

// ---------------------------------------------------------------------------
// 日
// ---------------------------------------------------------------------------

/** 先の日は、何日あとまで選べるか。 */
const DAYS_AHEAD = 6;

/**
 * 公開API：この画面で夕食を決められる日。今日と、これからの献立の日。献立のない日は、今日と明日で、献立の曜日でない日だけ
 * （献立の曜日で、まだ献立がない日に1日だけ入れると、その週の献立が作られなくなるため）。みんな外で食べる日・もう作った日は出さない。
 */
export function fridgeDays(state: AppState): ISODate[] {
  const out: ISODate[] = [];
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const date = addDays(state.today, i);
    const meal = mealOn(state, date);
    if (meal) {
      const open = meal.status === 'planned' || (i === 0 && meal.status !== 'cooked');
      if (open && !everyoneOut(state.household, meal)) out.push(date);
    } else if (i <= 1 && !state.household.settings.dinnerWeekdays.includes(weekdayOf(date)) && servingsFor(state.household) > 0) {
      out.push(date);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 家にある物
// ---------------------------------------------------------------------------

const lower = (level: StockLevel): StockLevel => (level === 'plenty' ? 'some' : 'none');

/** その日に使えるか（冷凍なら、日持ちを見ない）。 */
const lastsUntil = (it: Pick<InventoryItem, 'acquiredOn' | 'frozen'>, ing: Ingredient, date: ISODate): boolean =>
  it.frozen || diffDays(date, it.acquiredOn) <= ing.shelfLifeDays;

/**
 * 答えを入れた在庫。記録にある物は、買った日と冷凍のしるしを残し、聞いた日（seenOn）を書く。日持ちを過ぎた物を「まだある」と
 * 言われたら、今日か明日に使うときだけ、その日まで使えることにする（食べられるかは、家で見て決めてもらう）。
 */
function stockWith(state: AppState, catalog: Catalog, date: ISODate, picks: readonly FridgePick[]): InventoryItem[] {
  const out = state.inventory.map((i) => ({ ...i }));
  for (const { ingredientId, level } of picks) {
    const ing = catalog.ingredientById.get(ingredientId);
    if (!ing) continue;
    const it = out.find((i) => i.ingredientId === ingredientId);
    if (!it) {
      if (level !== 'none') out.push({ ingredientId, level, acquiredOn: state.today, frozen: false });
      continue;
    }
    if (level === 'none') {
      Object.assign(it, { level, frozen: false });
      delete it.seenOn;
      continue;
    }
    if (it.level === 'none') Object.assign(it, { acquiredOn: state.today, frozen: false });
    else if (!lastsUntil(it, ing, date) && diffDays(date, state.today) <= 1) it.acquiredOn = addDays(date, -ing.shelfLifeDays);
    Object.assign(it, { level, seenOn: state.today });
  }
  return out;
}

/** その日より前の献立（夕食と、ほかの食事）で使う食材。1つの料理に使うたびに1つ（買い物リストと同じ数え方）。 */
function usesBefore(state: AppState, catalog: Catalog, date: ISODate): string[] {
  const out: string[] = [];
  for (const m of state.meals) {
    if (m.date < state.today || m.date >= date) continue;
    if (m.status === 'planned' && m.servings > 0 && !everyoneOut(state.household, m)) {
      for (const d of mealDishes(state.household, catalog, m)) out.push(...ingredientsOf(state.household, d).map((x) => x.ingredientId));
    }
    if (m.date > state.today) {
      for (const x of extrasOn(state.household, catalog, m.date)) out.push(...ingredientsOf(state.household, x.dish).map((y) => y.ingredientId));
    }
  }
  return out;
}

type Levels = ReadonlyMap<string, StockLevel>;

/** 食材1つを、今の家族に出せるか確かめるための、名前だけの料理。 */
const PROBE: Dish = { id: '__fridge', name: '', role: 'side', protein: 'none', genre: 'other', minutes: 1, ingredients: [], kidFriendly: true, spicy: false, tags: [], adjusted: true };

interface Kit {
  /** 家にある物を、選んだとおりに入れた状態（在庫だけが違う）。 */
  state: AppState;
  catalog: Catalog;
  env: PlanEnv;
  slot: Slot;
  servings: number;
  /** その日に使える、家にある物。 */
  levels: Levels;
  tooOld: string[];
  /** 「切れた」と聞いている調味料。 */
  ranOut: ReadonlySet<string>;
  /** この食材を、その日に食べる家族に出せるか。 */
  safe: (ing: Ingredient) => boolean;
}

function kitOf(state: AppState, catalog: Catalog, date: ISODate, picks: readonly FridgePick[]): Kit {
  const inventory = stockWith(state, catalog, date, picks);
  const s: AppState = { ...state, inventory };
  const env = makeEnv(s, catalog, new Set([date]), seedFrom(`${state.household.id}${date}fridge`));
  const slot = makeSlot(env, date, mealOn(state, date)?.absentMemberIds ?? []);
  const levels = new Map<string, StockLevel>();
  const tooOld: string[] = [];
  for (const id of new Set(picks.map((p) => p.ingredientId))) {
    const ing = catalog.ingredientById.get(id);
    const it = inventory.find((i) => i.ingredientId === id);
    if (!ing || ing.pantry || !it || it.level === 'none') continue;
    if (lastsUntil(it, ing, date)) levels.set(id, it.level);
    else tooOld.push(ing.name);
  }
  for (const id of usesBefore(state, catalog, date)) if (levels.has(id)) levels.set(id, lower(levels.get(id)!));
  const safety = new Map<string, boolean>();
  return {
    state: s,
    catalog,
    env,
    slot,
    servings: servingsFor(state.household, slot.absent),
    levels,
    tooOld,
    ranOut: new Set(inventory.filter((i) => i.level === 'none' && catalog.ingredientById.get(i.ingredientId)?.pantry).map((i) => i.ingredientId)),
    safe: (ing) => {
      let ok = safety.get(ing.id);
      if (ok === undefined) {
        const res = safetyFor(env, { ...PROBE, name: ing.name, ingredients: [{ ingredientId: ing.id, amount: 1 }] }, slot.eaters);
        safety.set(ing.id, (ok = isAllowed(res, state.household)));
      }
      return ok;
    },
  };
}

/** 家にある分で足りる量（unit）。「少し」は1パックの半分。 */
const coversUpTo = (level: StockLevel | undefined, ing: Ingredient): number =>
  level === 'plenty' ? Infinity : level === 'some' && ing.pack ? ing.pack.size / 2 : 0;

// ---------------------------------------------------------------------------
// 料理が作れるか
// ---------------------------------------------------------------------------

interface Cooked {
  /** 材料を替えた料理（替えなければ、もとの料理）。 */
  dish: Dish;
  swaps: MealSwap[];
  /** 足りない食材と、買う量（unit）。 */
  missing: { ing: Ingredient; amount: number }[];
  /** この料理を作ったあとに、家に残る物。 */
  levels: Levels;
}

/** 家にある物で、その料理が作れるか。足りない材料は、代わりの食材 → なしで作る → 買う、の順に考える。 */
function cookWith(kit: Kit, dish: Dish, levels: Levels): Cooked | null {
  const { catalog, servings, state } = kit;
  const items = ingredientsOf(state.household, dish).filter((di) => di.amount > 0);
  // 「うちの材料メモ」で材料を変えた定番でも、なくても作れるしるしと代わりの食材は、もとの料理のものを使う。
  const marks = new Map((catalog.dishById.get(dish.id)?.ingredients ?? []).map((di) => [di.ingredientId, di]));
  const swaps: MealSwap[] = [];
  const missing: Cooked['missing'] = [];
  /** 1つの食材を、この料理で使う量（大人1人分）。 */
  const taken = new Map<string, number>();
  const has = (ing: Ingredient, amount: number) => ((taken.get(ing.id) ?? 0) + amount) * servings <= coversUpTo(levels.get(ing.id), ing) + 1e-9;
  const take = (ing: Ingredient, amount: number) => taken.set(ing.id, (taken.get(ing.id) ?? 0) + amount);
  const short: { di: DishIngredient; ing: Ingredient }[] = [];
  for (const di of items) {
    const ing = catalog.ingredientById.get(di.ingredientId);
    if (!ing) return null;
    if (ing.pantry) {
      if (kit.ranOut.has(ing.id)) missing.push({ ing, amount: di.amount * servings });
    } else if (has(ing, di.amount)) take(ing, di.amount);
    else short.push({ di, ing });
  }
  for (const { di, ing } of short) {
    const mark = marks.get(di.ingredientId);
    const scale = mark && mark.amount > 0 ? di.amount / mark.amount : 1;
    const use = (mark?.instead ?? [])
      .map((x) => ({ to: catalog.ingredientById.get(x.ingredientId), amount: Math.round(x.amount * scale * 1000) / 1000 }))
      .find((x): x is { to: Ingredient; amount: number } => !!x.to && has(x.to, x.amount) && kit.safe(x.to));
    if (use) {
      take(use.to, use.amount);
      swaps.push({ dishId: dish.id, from: ing.id, to: { ingredientId: use.to.id, amount: use.amount } });
    } else if (mark?.optional) swaps.push({ dishId: dish.id, from: ing.id, to: null });
    else missing.push({ ing, amount: di.amount * servings - Math.min(di.amount * servings, coversUpTo(levels.get(ing.id), ing)) });
  }
  const made = withMealSwaps(state.household, dish, swaps);
  if (swaps.length > 0 && !isAllowed(safetyFor(kit.env, made, kit.slot.eaters), state.household)) return null;
  const left = new Map(levels);
  for (const id of taken.keys()) left.set(id, lower(left.get(id) ?? 'none'));
  return { dish: made, swaps, missing, levels: left };
}

/** 主菜を作ったあとに残る物だけで作れる副菜・汁物。主菜と同じ材料の物（豆腐ステーキと豆腐の味噌汁）しか作れなければ、付けない。 */
function sidesWith(kit: Kit, main: Cooked): Cooked[] {
  const isRaku = main.dish.role === 'raku';
  const out: string[] = [];
  for (const d of kit.env.sides) {
    const made = allowedOn(kit.env, d, kit.slot) && !repeatsMain(kit.env, d, main.dish) ? cookWith(kit, d, main.levels) : null;
    if (!made || made.missing.length > 0) out.push(d.id);
  }
  for (;;) {
    const picked: Cooked[] = [];
    let levels = main.levels;
    let failed: string | null = null;
    for (const d of pickSides(kit.env, kit.slot, main.dish, isRaku, out).sides) {
      const made = cookWith(kit, d, levels);
      if (!made || made.missing.length > 0) {
        failed = d.id;
        break;
      }
      picked.push(made);
      levels = made.levels;
    }
    if (failed === null) return picked;
    out.push(failed); // 1つめの副菜と同じ物を使うので、足りない。ほかの物で選び直す。
  }
}

function needOf(ing: Ingredient, amount: number): FridgeNeed {
  const note = ing.access && ing.access !== 'near' ? { note: `${ACCESS_LABEL[ing.access]}で` } : {};
  if (ing.pantry) return { ingredientId: ing.id, name: ing.name, quantity: '買い足し', yen: null, ...note };
  const packs = packCount(amount, ing);
  const buying = packs !== null && ing.pack ? packs * ing.pack.size : roundAmount(amount, ing.unit);
  const yen = ingredientCost(ing, buying);
  return { ingredientId: ing.id, name: ing.name, quantity: quantityText(ing, buying, packs), yen: yen === null ? null : Math.round(yen), ...note };
}

/** その料理に使う、家にある食材（たくさん使う順：1パックに対する割合で比べる）。 */
function homeFoods(kit: Kit, made: Cooked): Ingredient[] {
  const lack = new Set(made.missing.map((m) => m.ing.id));
  return ingredientsOf(kit.state.household, made.dish)
    .flatMap((di) => {
      const ing = kit.catalog.ingredientById.get(di.ingredientId);
      return ing && !ing.pantry && !lack.has(ing.id) && di.amount > 0 ? [{ ing, share: di.amount / (ing.pack?.size ?? di.amount) }] : [];
    })
    .sort((a, b) => b.share - a.share)
    .map((x) => x.ing);
}

/** ほかの日の献立で、この食材を家の分から使うことになっている日（買い物リストに、まだ買っていない物として載っていない日）。 */
function plannedUses(state: AppState, catalog: Catalog, date: ISODate): Map<string, ISODate[]> {
  const toBuy = new Set<string>();
  for (const l of state.shopping) {
    if (l.date < state.today) continue;
    for (const it of l.items) if (!it.checked) for (const d of it.forDates) toBuy.add(`${it.ingredientId}|${d}`);
  }
  const out = new Map<string, ISODate[]>();
  for (const m of state.meals) {
    if (m.date < state.today || m.date === date || m.status !== 'planned' || everyoneOut(state.household, m)) continue;
    for (const d of mealDishes(state.household, catalog, m)) {
      for (const { ingredientId: id } of ingredientsOf(state.household, d)) {
        if (catalog.ingredientById.get(id)?.pantry || toBuy.has(`${id}|${m.date}`)) continue;
        if (!out.get(id)?.includes(m.date)) out.set(id, [...(out.get(id) ?? []), m.date]);
      }
    }
  }
  return out;
}

/** 家にないことが多い調味料（ナンプラーなど）のうち、この料理に使い、まだ家で使ったことも買ったこともない物。 */
function rareSeasonings(kit: Kit, dishes: readonly Dish[]): string[] {
  const { state, catalog } = kit;
  const used = new Set(state.inventory.filter((i) => i.level !== 'none').map((i) => i.ingredientId));
  for (const r of state.history) {
    if (r.status !== 'cooked') continue;
    for (const id of r.dishIds) {
      const d = findDishIn(state.household, catalog, id);
      if (d) for (const x of ingredientsOf(state.household, d)) used.add(x.ingredientId);
    }
  }
  return uniq(
    dishes.flatMap((d) =>
      ingredientsOf(state.household, d).flatMap((x) => {
        const ing = catalog.ingredientById.get(x.ingredientId);
        return ing?.rare && !used.has(ing.id) && !kit.ranOut.has(ing.id) ? [ing.name] : [];
      }),
    ),
  );
}

const shortDay = (state: AppState, date: ISODate): string => (diffDays(date, state.today) <= 1 ? dateLabel(state.today, date) : formatJa(date));

/** 選ぶ前に見せること。 */
function noticesOf(kit: Kit, made: readonly Cooked[], planned: ReadonlyMap<string, ISODate[]>): string[] {
  const { state, env, slot } = kit;
  const out: string[] = [];
  const head = made[0].dish;
  const gap = nearestGap(env, head.id, slot.date);
  if (gap !== null && gap <= 7) {
    const near = (env.eaten.get(head.id) ?? []).filter((d) => d !== slot.date && Math.abs(diffDays(d, slot.date)) === gap)[0];
    out.push(near < state.today ? `${formatJa(near)}にも食べました` : `${shortDay(state, near)}の献立にも入っています`);
  }
  for (const ing of uniq(made.flatMap((m) => homeFoods(kit, m)))) {
    const later = (planned.get(ing.id) ?? []).filter((d) => d > slot.date);
    if (later.length > 0) out.push(`${later.map((d) => shortDay(state, d)).join('・')}に使う${ing.name}を、先に使います`);
  }
  const rare = rareSeasonings(kit, made.map((m) => m.dish));
  if (rare.length > 0) out.push(`${rare.join('・')}を使います`);
  return out;
}

/** すすめる理由として札に出す、点数の理由（時間や旬より、その家族だけの理由）。どれも家の食材で作るので、「使い切るため」は出さない。 */
const REASON_FROM = 3.5;

/** 順番の点：ふだんの献立の点数に、家の食材をたくさん使うほど足し、代わり・なし・家にないかもしれない調味料・ほかの日の分があれば引く。 */
function rankOf(kit: Kit, made: Cooked, planned: ReadonlyMap<string, ISODate[]>): { score: number; reason: string | null } {
  const { dish, swaps } = made;
  const { score, factors } = dish.role === 'raku' ? scoreRaku(kit.env, kit.slot, dish) : scoreMain(kit.env, kit.slot, dish);
  const foods = homeFoods(kit, made);
  const old = foods.filter((ing) => {
    const it = kit.env.inventory.get(ing.id);
    return it && !it.frozen && ing.shelfLifeDays - diffDays(kit.slot.date, it.acquiredOn) <= 1 && diffDays(kit.slot.date, it.acquiredOn) > 0;
  });
  const reserved = foods.filter((ing) => (planned.get(ing.id) ?? []).some((d) => d > kit.slot.date));
  const best = factors.filter((f) => !f.stock).sort((a, b) => b.priority - a.priority)[0];
  return {
    score:
      score +
      (foods.length > 0 ? 1.2 * Math.min(4, foods.length) : -2) +
      Math.min(2, old.length) -
      0.8 * swaps.filter((x) => x.to).length -
      0.5 * swaps.filter((x) => !x.to).length -
      1.5 * rareSeasonings(kit, [dish]).length -
      1.5 * reserved.length,
    reason: best && best.priority >= REASON_FROM ? best.text : null,
  };
}

/** その日の夕食の主役にできる料理（主菜と、ラク日の料理。材料のわからない自由入力の定番は除く）。 */
function headsOf(kit: Kit): Dish[] {
  return [...kit.env.mains, ...kit.env.rakus].filter(
    (d) => ingredientsOf(kit.state.household, d).length > 0 && allowedOn(kit.env, d, kit.slot),
  );
}

/** 買う物が惣菜だけのラク日の料理（「お惣菜の唐揚げ」を買えば作れる、など）は、作れる料理が増えたとは数えない。 */
const isTakeout = (dish: Dish, missing: Cooked['missing']) => dish.role === 'raku' && missing.some((m) => m.ing.aisle === 'deli');

/** 公開API：家にある物で作れる料理と、あと1品買えば作れる料理。 */
export function fridgeDishes(state: AppState, catalog: Catalog, date: ISODate, picks: readonly FridgePick[]): FridgeResult {
  const kit = kitOf(state, catalog, date, picks);
  const planned = plannedUses(state, catalog, date);
  const found: { made: Cooked; score: number; out: FridgeDish }[] = [];
  for (const dish of headsOf(kit)) {
    const made = cookWith(kit, dish, kit.levels);
    if (!made || made.missing.length > 1 || isTakeout(dish, made.missing)) continue;
    const [lack] = made.missing;
    const { score, reason } = rankOf(kit, made, planned);
    found.push({
      made,
      score,
      out: {
        dishId: dish.id,
        name: dish.name,
        role: dish.role === 'raku' ? 'raku' : 'main',
        minutes: dish.minutes,
        foods: homeFoods(kit, made).map((i) => i.id),
        swaps: made.swaps,
        buy: lack ? needOf(lack.ing, lack.amount) : null,
        reason,
        notices: noticesOf(kit, [made], planned),
      },
    });
  }
  // 主菜を先に、ラクに作れる料理をあとに。それぞれ、おすすめの順。
  found.sort((a, b) => Number(a.out.role === 'raku') - Number(b.out.role === 'raku') || b.score - a.score);
  const oneMore = found.filter((x) => x.out.buy).map((x) => x.out);
  const buys = new Map<string, FridgeBuy>();
  for (const { dishId, buy } of oneMore) {
    if (!buy) continue;
    const b = buys.get(buy.ingredientId) ?? { ingredientId: buy.ingredientId, name: buy.name, dishIds: [], yen: buy.yen, ...(buy.note ? { note: buy.note } : {}) };
    b.dishIds.push(dishId);
    if (buy.yen !== null && (b.yen === null || buy.yen < b.yen)) b.yen = buy.yen;
    buys.set(buy.ingredientId, b);
  }
  return {
    ready: found.filter((x) => !x.out.buy).map((x) => x.out),
    oneMore,
    buys: [...buys.values()].sort((a, b) => b.dishIds.length - a.dishIds.length || (a.yen ?? Infinity) - (b.yen ?? Infinity) || compareJa(a.name, b.name)),
    tooOld: kit.tooOld,
  };
}

// ---------------------------------------------------------------------------
// 選ぶ食材
// ---------------------------------------------------------------------------

const GROUPS: readonly { key: Exclude<FridgeGroupKey, 'stock'>; label: string; aisles: readonly Aisle[] }[] = [
  { key: 'meat', label: '肉・魚', aisles: ['meat', 'fish'] },
  { key: 'dairy', label: '卵・豆腐・乳製品', aisles: ['dairy_egg', 'tofu'] },
  { key: 'veg', label: '野菜・きのこ', aisles: ['produce'] },
  { key: 'other', label: 'めん・缶詰・冷凍食品', aisles: ['staple', 'dry', 'seasoning', 'frozen', 'deli'] },
];

/** 日持ちを過ぎても、何日あとまで「まだありますか」と聞くか。 */
const ASK_AFTER_DAYS = 7;

/**
 * はじめに入れておく答え。「作りましたか」にまだ答えのない夕食は、作ったものとして引く：買ったパックの半分以上が残る使い方なら
 * 「少し」、残らないなら選ばない（「まだありますか」と聞くだけにする）。
 */
function likelyLevel(state: AppState, catalog: Catalog, ing: Ingredient, it: InventoryItem): FridgeFood['level'] {
  let level = it.level;
  for (const m of state.meals) {
    if (m.status !== 'unconfirmed' || m.date < (it.seenOn ?? it.acquiredOn) || everyoneOut(state.household, m)) continue;
    const uses = mealDishes(state.household, catalog, m).flatMap((d) => ingredientsOf(state.household, d).filter((di) => di.ingredientId === ing.id));
    const used = uses.reduce((n, di) => n + di.amount * m.servings, 0);
    if (used <= 0) continue;
    const packs = packCount(used, ing);
    const left = packs !== null && ing.pack ? packs * ing.pack.size - used : 0;
    level = level === 'plenty' && ing.pack && left >= ing.pack.size / 2 ? 'some' : 'none';
  }
  return level === 'none' ? null : level;
}

/**
 * 公開API：選ぶ食材。はじめの組は、前の買い物から（在庫の記録にある物は、はじめから選んでおく。もう使ったはずの物・日持ちを過ぎた
 * 物・前の買い物リストに載っていたのにチェックのない物は、選ばずに出す）。あとは売り場ごとに、使える料理の多い順（代わりに使えるだけの
 * 料理は、少なめに数える）。今の家族に出せる料理のどれにも使わない食材は出さない。
 */
export function fridgeFoods(state: AppState, catalog: Catalog, date: ISODate): FridgeGroup[] {
  const kit = kitOf(state, catalog, date, []);
  const { household } = state;
  const count = new Map<string, number>();
  const weight = new Map<string, number>();
  for (const dish of [...headsOf(kit), ...kit.env.sides.filter((d) => allowedOn(kit.env, d, kit.slot))]) {
    const marks = new Map((catalog.dishById.get(dish.id)?.ingredients ?? []).map((di) => [di.ingredientId, di]));
    const ids = new Map<string, number>();
    for (const di of ingredientsOf(household, dish)) {
      ids.set(di.ingredientId, 1);
      for (const x of marks.get(di.ingredientId)?.instead ?? []) {
        const ing = catalog.ingredientById.get(x.ingredientId);
        if (ing && kit.safe(ing) && !ids.has(ing.id)) ids.set(ing.id, 0.3);
      }
    }
    for (const [id, w] of ids) {
      count.set(id, (count.get(id) ?? 0) + 1);
      weight.set(id, (weight.get(id) ?? 0) + w);
    }
  }
  const planned = plannedUses(state, catalog, date);
  const foodOf = (ing: Ingredient): FridgeFood => ({
    id: ing.id,
    name: ing.name,
    level: null,
    usedOn: planned.get(ing.id) ?? [],
    dishes: count.get(ing.id) ?? 0,
  });
  const usable = catalog.ingredients.filter((i) => (count.get(i.id) ?? 0) > 0);
  const stock: { food: FridgeFood; order: number }[] = [];
  const listed = new Set<string>();
  for (const l of state.shopping) {
    if (l.date < state.today) for (const it of l.items) if (it.forDates.some((d) => d >= state.today)) listed.add(it.ingredientId);
  }
  for (const ing of usable) {
    const it = state.inventory.find((i) => i.ingredientId === ing.id);
    if (ing.pantry) {
      if (it?.level === 'none') stock.push({ food: { ...foodOf(ing), ranOut: true }, order: 3e4 });
      continue;
    }
    if (it && it.level !== 'none') {
      const left = ing.shelfLifeDays - diffDays(state.today, it.acquiredOn);
      const old = !it.frozen && left < 0;
      if (old && left < -ASK_AFTER_DAYS) continue;
      const record = { acquiredOn: it.acquiredOn, frozen: it.frozen, old };
      const level = old ? null : likelyLevel(state, catalog, ing, it);
      // 日持ちの短い物を先に。冷凍した物はそのあと。もう使ったはずの物と、日持ちを過ぎた物は、最後に聞く。
      stock.push({ food: { ...foodOf(ing), level, record }, order: old ? 2.5e4 - left : level === null ? 2e4 + left : it.frozen ? 1e4 : left });
    } else if (listed.has(ing.id) && it?.level !== 'none') stock.push({ food: foodOf(ing), order: 1.5e4 });
  }
  stock.sort((a, b) => a.order - b.order || b.food.dishes - a.food.dishes || compareJa(a.food.name, b.food.name));
  const seen = new Set(stock.map((x) => x.food.id));
  const groups: FridgeGroup[] = GROUPS.map(({ key, label, aisles }) => ({
    key,
    label,
    foods: usable
      .filter((i) => !i.pantry && !seen.has(i.id) && aisles.includes(i.aisle))
      .map(foodOf)
      .sort((a, b) => weight.get(b.id)! - weight.get(a.id)! || compareJa(a.name, b.name)),
  }));
  return [{ key: 'stock' as const, label: '前の買い物から', foods: stock.map((x) => x.food) }, ...groups].filter((g) => g.foods.length > 0);
}

// ---------------------------------------------------------------------------
// 選んだ料理で、その日の夕食を決める
// ---------------------------------------------------------------------------

/** まだ買っていない物の、使う日（今日からの買い物リスト）。 */
function toBuyDays(state: AppState): Map<string, Set<ISODate>> {
  const out = new Map<string, Set<ISODate>>();
  for (const l of state.shopping) {
    if (l.date < state.today) continue;
    for (const it of l.items) if (!it.checked) out.set(it.ingredientId, new Set([...(out.get(it.ingredientId) ?? []), ...it.forDates]));
  }
  return out;
}

/** 料理を決めたあとの状態。決められない（家族や献立が変わった・足りない物が2つ以上ある）なら null。 */
function applyChoice(state: AppState, catalog: Catalog, { date, dishId, picks }: FridgeChoice): { state: AppState; detail: FridgeMeal } | null {
  if (!fridgeDays(state).includes(date)) return null;
  const kit = kitOf(state, catalog, date, picks);
  const dish = headsOf(kit).find((d) => d.id === dishId);
  const main = dish ? cookWith(kit, dish, kit.levels) : null;
  if (!main || main.missing.length > 1) return null;
  const made = [main, ...sidesWith(kit, main)];
  const buy = main.missing[0];
  const swaps = made.flatMap((m) => m.swaps);

  const s = clone(state);
  s.inventory = stockWith(s, catalog, date, picks);
  // 「もうない」「少しだけ」と言われた物は、先の日の分に買ってあると数えていた分を外して、数え直す。
  const rank: Record<StockLevel, number> = { none: 0, some: 1, plenty: 2 };
  for (const p of picks) {
    const was = state.inventory.find((i) => i.ingredientId === p.ingredientId);
    if (rank[p.level] < (was ? rank[was.level] : 1)) releaseBought(s, p.ingredientId);
  }
  if (buy) {
    if (!picks.some((p) => p.ingredientId === buy.ing.id)) {
      const it = s.inventory.find((i) => i.ingredientId === buy.ing.id);
      if (it) Object.assign(it, { level: 'none', frozen: false });
    }
    releaseBought(s, buy.ing.id);
  }
  const reason = buy ? `${buy.ing.name}を買えば、あとは家にある物で作れる` : '家にある物だけで作れる';
  replaceMeal(s, rebuildMeal(s, catalog, date, made.map((m) => m.dish.id), { changedBy: 'user', reasons: [reason], swaps }));
  dropProposalsFor(s, [date]);
  refreshShopping(s, catalog);
  // 今日の買い物でチェックした物を、先の日の分と分け合うと足りないときは、「あと1パック」がその日の分としても載る。
  // その日の分は家にあるので、買った記録から外して数え直す（先の日の分だけが載る）。
  const atHome = uniq(made.flatMap((m) => homeFoods(kit, m).map((i) => i.id)));
  const stillListed = atHome.filter((id) => toBuyDays(s).get(id)?.has(date));
  if (stillListed.length > 0) {
    for (const id of stillListed) releaseBought(s, id);
    refreshShopping(s, catalog);
  }

  const meal = mealOn(s, date)!;
  const nameOf = (id: string) => catalog.ingredientById.get(id)?.name ?? id;
  const before = toBuyDays(state);
  const after = toBuyDays(s);
  const putBack = [...after]
    .filter(([id]) => id !== buy?.ing.id)
    .map(([id, days]) => ({ name: nameOf(id), dates: [...days].filter((d) => d !== date && !before.get(id)?.has(d)).sort() }))
    .filter((x) => x.dates.length > 0);
  const saved = [...before.keys()].filter((id) => !after.has(id)).map(nameOf);
  // 主菜と副菜の両方に使う食材は、1つにまとめる。
  const used = new Map<string, { ing: Ingredient; amount: number; from: string[] }>();
  for (const m of made) {
    for (const ing of homeFoods(kit, m)) {
      const x = used.get(ing.id) ?? { ing, amount: 0, from: [] };
      x.amount += (ingredientsOf(s.household, m.dish).find((di) => di.ingredientId === ing.id)?.amount ?? 0) * kit.servings;
      x.from = uniq([...x.from, ...m.swaps.filter((w) => w.to?.ingredientId === ing.id).map((w) => nameOf(w.from))]);
      used.set(ing.id, x);
    }
  }
  return {
    state: s,
    detail: {
      meal,
      foods: [...used.values()].map(({ ing, amount, from }) => ({
        id: ing.id,
        name: ing.name,
        amount: amountText(ing, amount),
        ...(from.length > 0 ? { insteadOf: from.join('・') } : {}),
      })),
      without: uniq(swaps.filter((x) => !x.to).map((x) => nameOf(x.from))),
      buy: buy ? needOf(buy.ing, buy.amount) : null,
      notices: uniq([...noticesOf(kit, made, plannedUses(state, catalog, date)), ...meal.warnings]),
      putBack,
      saved,
    },
  };
}

/** 公開API：その料理に決めたら、その日の夕食がどうなるか（副菜・汁物、使う量、買う物）。決められない料理なら null。state は変わらない。 */
export function fridgeMeal(state: AppState, catalog: Catalog, choice: FridgeChoice): FridgeMeal | null {
  return applyChoice(state, catalog, choice)?.detail ?? null;
}

/** 名前を並べる（4つ以上なら、3つまでにして数を添える）。 */
const listNames = (names: readonly string[]): string => (names.length > 3 ? `${names.slice(0, 3).join('・')}など${names.length}品` : names.join('・'));

/**
 * ほかの日の分が足りなくなって、買い物リストに入れた物の知らせ（「玉ねぎは、明日の分が足りないので、買い物リストに入れました。」）。
 * なければ空。決めた料理に使わない物（残りは少しと答えた物）も入るので、わけを添える。before：決める前に見せるとき（「…入れます。」）。
 */
export function putBackText(state: AppState, putBack: FridgeMeal['putBack'], before = false): string {
  if (putBack.length === 0) return '';
  const days = uniq(putBack.flatMap((x) => x.dates)).sort();
  const whose = days.length === 1 ? dayWord(state.today, days[0]) : 'ほかの日';
  return `${listNames(putBack.map((x) => x.name))}は、${whose}の分が足りないので、買い物リストに入れ${before ? 'ます' : 'ました'}。`;
}

/** 買わなくてよくなる物の知らせ。なければ空。before は putBackText と同じ。 */
export function savedText(saved: readonly string[], before = false): string {
  return saved.length > 0 ? `${listNames(saved)}は、買わなくてよくなり${before ? 'ます' : 'ました'}。` : '';
}

/** 料理はあるのに、その日の家族には出せないわけ。safety：食べられない物が入る、taste：選んだ国や好みと違う、season：季節が違う。 */
export type NoDishReason = 'safety' | 'taste' | 'season';

/** 食材の札にない食材（調味料のほか）の、選べないわけ。 */
export type NoCardReason =
  /** その日に食べる人に、食べられない人がいる。brand：入っているかどうかが、銘柄で違う物（要確認）。 */
  | { kind: 'cannot'; who: string[]; brand: boolean }
  /** この食材を使う夕食が、料理の一覧にない。 */
  | { kind: 'none' }
  /** 使う夕食はあるが、いまは出せない（わけは、当てはまるだけ全部）。 */
  | { kind: 'unfit'; why: NoDishReason[] };

/** 公開API：fridgeFoods の札にない食材を、なぜ選べないか。書いてもらった食材に、わけを添えて答えるのに使う。 */
export function whyNoCard(state: AppState, catalog: Catalog, date: ISODate, ingredientId: string): NoCardReason {
  const { env, slot } = kitOf(state, catalog, date, []);
  const { household } = state;
  const ing = catalog.ingredientById.get(ingredientId);
  if (!ing) return { kind: 'none' };
  const probe: Dish = { ...PROBE, name: ing.name, ingredients: [{ ingredientId, amount: 1 }] };
  const cannot = slot.eaters
    .map((m) => ({ who: m.nickname, result: checkDishSafetyFor(probe, [m], household, catalog) }))
    .filter((x) => !isAllowed(x.result, household));
  if (cannot.length > 0) return { kind: 'cannot', who: cannot.map((x) => x.who), brand: cannot.every((x) => x.result.status === 'uncertain') };
  const using = [...env.mains, ...env.sides, ...env.rakus].filter(
    (d) =>
      ingredientsOf(household, d).some((di) => di.ingredientId === ingredientId) ||
      catalog.dishById.get(d.id)?.ingredients.some((di) => di.instead?.some((x) => x.ingredientId === ingredientId)),
  );
  if (using.length === 0) return { kind: 'none' };
  const rules: [NoDishReason, (d: Dish) => boolean][] = [
    ['safety', (d) => isAllowed(safetyFor(env, d, slot.eaters), household)],
    ['taste', (d) => fitsTaste(env, d, slot.genre) && fitsAccess(env, d)],
    ['season', (d) => inSeason(d, date)],
  ];
  return { kind: 'unfit', why: rules.filter(([, fits]) => using.some((d) => !fits(d))).map(([why]) => why) };
}

/**
 * 公開API：その日の夕食に決める。選んだ物を在庫に入れ（買った日は、記録があればそのまま）、献立と買い物リストを直す。
 * トークには、ボタンを押したときと同じように「いまある物で「豚の生姜焼き」にする」と残す。
 */
export function decideFridge(state: AppState, catalog: Catalog, choice: FridgeChoice): FridgeDecision {
  const before = chatIds(state);
  const done = applyChoice(state, catalog, choice);
  const name = findDishIn(state.household, catalog, choice.dishId)?.name ?? '';
  if (!done) {
    const s = clone(state);
    addUserMessage(s, name ? `いまある物で「${name}」にする` : 'いまある物で作る', { tap: true });
    addBotMessage(s, '家族や献立が変わったので、この料理には決められませんでした。もう一度「いまある物で作る」を開いて、選び直してください。');
    return { state: s, replies: newBotMessages(s, before), ok: false };
  }
  const { state: s, detail } = done;
  const { meal, buy, foods, without, putBack, saved } = detail;
  addUserMessage(s, `いまある物で「${name}」にする`, { tap: true });
  const day = dateLabel(s.today, choice.date);
  const lines = [
    `${day}の夕食は、${namesLine(s, catalog, meal.dishIds)}にしました。`,
    buy ? `${buy.name}を買えば、あとは家にある物で作れます。買い物リストに入れました。` : '家にある物だけで作れます。',
    swapSentences(foods, without).join(''),
    putBackText(s, putBack),
    savedText(saved),
  ].filter((x) => x);
  addBotMessage(s, lines.join('\n'), { card: { kind: 'meal', date: choice.date }, actions: [...mealActions(s, choice.date), ...(buy ? [BTN_SHOPPING] : [])] });
  return { state: s, replies: newBotMessages(s, before), ok: true };
}
