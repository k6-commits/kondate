// 作り方：料理の手順と、食べる人数分の分量（料理モード・材料の一覧に使う）。
// 手順の文は data/recipes（料理マスタの料理だけ）。分量は、料理の材料（大人1人分）× 量の合計（SERVING_WEIGHT）から毎回作る。
//
// 分量の書き方（台所で量れる形にする）
// - 大さじ1より少なければ小さじ、小さじ3以上は大さじ。1より少ない量は 1/4・1/3・1/2・2/3・3/4。ごく少ないものは「少々」。
//   大さじ5以上には「約100ml」と目安を添える。
// - g は 10g より少なければ1g、50g までは5g、それより多ければ10g きざみ。野菜・きのこなどには「約1/4玉」と目安を添える。
// - 個・本・丁は、1より少なければ1/4きざみ、3までは半分きざみ、それより多ければ整数。魚の切り身・卵・皮などは分けない（足りなくしない）。
// - 米は合。水は、60ml より少なければ大さじ。
// - 辛みのもと（食材の hot）は、子どもの分を取り分けてから入れるので、大人の分だけの量にする（家族全員の量を、減った鍋に入れると辛すぎる）。
import type { AppState, Catalog, Dish, DishIngredient, Household, Ingredient, Member, PlannedMeal, Unit } from './types';
import { SERVING_WEIGHT, UNIT_LABEL } from './types';
import { eatingMembers, everyoneOut, findDishIn, hasKids, ingredientsOf, servingsFor } from './context';

export interface RecipeAmount {
  ingredientId: string;
  /** 食材の正式な名前（「芽ひじき（乾燥）」）。 */
  name: string;
  /** （…）をとった短い名前（「芽ひじき」）。 */
  shortName: string;
  /** 食べる人数分の量（「大さじ2」「260g（約1/4玉）」「3切れ」「少々」）。 */
  amount: string;
  /** 分けて使うときの、この手順の分（「半分」「残り」など）。amount は、分けたあとの量。 */
  part?: string;
}

export interface CookingStep {
  text: string;
  /** この手順で使う材料と量。 */
  use: RecipeAmount[];
  /** 水の量（「230ml」「大さじ2」）。 */
  water?: string;
  /** 火にかける・待つ時間（分）。 */
  minutes?: number;
  /** 子どもの分のための手順（辛みを入れる前に取り分ける、など）。子どもが食べる日だけ入っている。 */
  kids: boolean;
  /** 手順に添えるひとこと。 */
  tips: string[];
}

export interface CookingRecipe {
  dishId: string;
  name: string;
  minutes: number;
  /** 量のもと（SERVING_WEIGHT の合計）。 */
  servings: number;
  ingredients: RecipeAmount[];
  /** 手順。空なら、作り方がない（自由入力の定番・材料を変えた定番）。 */
  steps: CookingStep[];
}

// ---------------------------------------------------------------------------
// 分量の書き方
// ---------------------------------------------------------------------------

/** 1より少ない量の書き方。 */
const FRACTIONS: [value: number, text: string][] = [
  [1 / 4, '1/4'],
  [1 / 3, '1/3'],
  [1 / 2, '1/2'],
  [2 / 3, '2/3'],
  [3 / 4, '3/4'],
  [1, '1'],
];
const QUARTERS = FRACTIONS.filter(([v]) => (v * 4) % 1 === 0);

const nearest = (x: number, list: [number, string][]): string =>
  list.reduce((best, f) => (Math.abs(f[0] - x) < Math.abs(best[0] - x) - 1e-9 ? f : best))[1];

/** 半分きざみ（1.5 → 「1と1/2」）。 */
function halves(x: number): string {
  const n = Math.round(x * 2) / 2;
  return Number.isInteger(n) ? String(n) : `${Math.floor(n) > 0 ? `${Math.floor(n)}と` : ''}1/2`;
}

function spoons(tsp: number, pinch = 1 / 6): string {
  if (tsp < pinch) return '少々';
  if (tsp < 0.9) return `小さじ${nearest(tsp, FRACTIONS)}`;
  if (tsp < 2.75) return `小さじ${halves(tsp)}`;
  return `大さじ${halves(tsp / 3)}`;
}

/** 液体（水・だし汁・牛乳など）の ml。 */
function volume(ml: number): string {
  if (ml < 7.5) return spoons(ml / 5);
  if (ml < 60) return `大さじ${halves(ml / 15)}`;
  const step = ml < 300 ? 10 : 50;
  return `${Math.round(ml / step) * step}ml`;
}

function roundGrams(g: number): number {
  const step = g < 10 ? 1 : g <= 50 ? 5 : 10;
  return Math.max(1, Math.round(g / step) * step);
}

/** 個・本・枚・丁などの数。 */
function pieces(x: number, whole: boolean): string {
  if (whole) return String(Math.max(1, Math.ceil(x - 0.25)));
  if (x < 0.95) return nearest(Math.max(x, 0.25), QUARTERS);
  if (x <= 3) return halves(x);
  return String(Math.round(x));
}

/** 数え方1つ分の重さがわかる食材の目安（「約1/4玉」）。少なすぎて書けないものは空。 */
function about(x: number, counter: string): string {
  if (counter === '小さじ') return `約${spoons(x)}`;
  if (x < 0.1) return '';
  const n = x < 0.18 ? '1/8' : x < 0.95 ? nearest(x, FRACTIONS) : x <= 3 ? halves(x) : String(Math.round(x));
  return `約${n}${counter}`;
}

/** 量（食材の unit での量）を、台所で量れる形に書く。 */
export function amountText(i: Pick<Ingredient, 'unit' | 'counter' | 'whole' | 'per' | 'spoon' | 'pinch'>, amount: number): string {
  if (i.counter === '合' && i.per) return `${halves(Math.max(0.5, Math.ceil((amount / i.per) * 2 - 0.25) / 2))}合`;
  switch (i.unit) {
    case 'tsp':
      return spoons(amount, i.pinch);
    case 'tbsp':
      return i.spoon && amount >= 4.75 ? `${spoons(amount * 3)}（約${roundGrams(amount * i.spoon.size)}${i.spoon.unit}）` : spoons(amount * 3);
    case 'g':
    case 'ml': {
      const main = i.unit === 'g' ? `${roundGrams(amount)}g` : volume(amount);
      // 目安は、書いた量から出す（同じ「15g」に、違う目安を添えない）。
      const hint = i.per && i.counter ? about((i.unit === 'g' ? roundGrams(amount) : amount) / i.per, i.counter) : '';
      return hint ? `${main}（${hint}）` : main;
    }
    default:
      return `${pieces(amount, i.whole ?? false)}${i.counter ?? UNIT_LABEL[i.unit satisfies Unit]}`;
  }
}

/** 分けて使うときの言い方（手順の文と同じ言葉）。 */
function partText(share: number, isLast: boolean): string {
  if (isLast) return '残り';
  const found = ([[1 / 4, '4分の1'], [1 / 3, '3分の1'], [1 / 2, '半分'], [2 / 3, '3分の2'], [3 / 4, '4分の3']] as [number, string][]).find(
    ([v]) => Math.abs(v - share) < 0.02,
  );
  return found?.[1] ?? '一部';
}

// ---------------------------------------------------------------------------
// 作り方
// ---------------------------------------------------------------------------

const shortNameOf = (name: string): string => name.replace(/（.*?）/g, '');

function amountOf(catalog: Catalog, di: DishIngredient, servings: number, share = 1): RecipeAmount {
  const i = catalog.ingredientById.get(di.ingredientId);
  const total = di.amount * servings * share;
  // マスタにない食材（自由入力の定番の材料）は、名前と数だけ出す。
  if (!i) return { ingredientId: di.ingredientId, name: di.ingredientId, shortName: di.ingredientId, amount: '' };
  return { ingredientId: i.id, name: i.name, shortName: shortNameOf(i.name), amount: amountText(i, total) };
}

/** 子ども（幼児・小学生）の分の量。0 なら、子どもは食べない。 */
const kidServingsOf = (eating: Member[]): number => eating.filter((m) => hasKids([m])).reduce((sum, m) => sum + SERVING_WEIGHT[m.ageBand], 0);

/**
 * 料理の作り方を、人数分の量で作る。servings：食べる人みんなの量。kidServings：そのうち子どもの分（0 より多ければ、子どもの分の手順・
 * ひとことを入れる）。
 * 「うちの材料メモ」で材料の種類を変えた定番と、自由入力の定番は、手順を出さない（書いてある手順と材料が合わないので。
 * 除外に合わせて材料を抜いた料理に、その材料を使う手順を見せないため）。
 */
export function recipeFor(household: Household, catalog: Catalog, dish: Dish, servings: number, kidServings: number): CookingRecipe {
  const kids = kidServings > 0;
  const items = ingredientsOf(household, dish);
  const byId = new Map(items.map((x) => [x.ingredientId, x]));
  const source = catalog.recipes.get(dish.id) ?? [];
  const fits = catalog.dishById.has(dish.id) && dish.ingredients.length === byId.size && dish.ingredients.every((x) => byId.has(x.ingredientId));

  const shown = fits ? source.filter((s) => kids || !s.kids) : [];
  // 子どもの分を取り分けたあとに入れる辛みは、大人の分だけ（子どもだけで食べる日は、減らしようがないのでそのまま）。
  const forAdults = servings - kidServings;
  const hotServings = shown.some((s) => s.kids) && forAdults > 0.05 ? forAdults : servings;
  const sized = (di: DishIngredient, share = 1): RecipeAmount =>
    amountOf(catalog, di, catalog.ingredientById.get(di.ingredientId)?.hot ? hotServings : servings, share);
  const used = new Map<string, number>();
  const steps = shown.map((s): CookingStep => {
    const step: CookingStep = {
      text: s.text,
      use: s.use.flatMap((u) => {
        const di = byId.get(u.ingredientId);
        if (!di) return [];
        const before = used.get(u.ingredientId) ?? 0;
        used.set(u.ingredientId, before + u.share);
        const amount = sized(di, u.share);
        if (u.share < 1) amount.part = partText(u.share, before > 0 && before + u.share > 0.98);
        return [amount];
      }),
      kids: s.kids ?? false,
      tips: [s.tip, kids ? s.kidTip : undefined].filter((t): t is string => t !== undefined),
    };
    if (s.minutes !== undefined) step.minutes = s.minutes;
    if (s.water !== undefined) step.water = volume(s.water * servings);
    return step;
  });

  return {
    dishId: dish.id,
    name: dish.name,
    minutes: dish.minutes,
    servings,
    ingredients: items.map((di) => sized(di)),
    steps,
  };
}

/** その日の献立の料理の作り方（主菜・副菜・汁物の順）。みんな外で食べる日・献立にない料理は出さない。 */
export function recipesOfMeal(state: AppState, catalog: Catalog, meal: PlannedMeal): CookingRecipe[] {
  if (everyoneOut(state.household, meal)) return [];
  const kids = kidServingsOf(eatingMembers(state.household, meal.absentMemberIds));
  return meal.dishIds.flatMap((id) => {
    const dish = findDishIn(state.household, catalog, id);
    return dish ? [recipeFor(state.household, catalog, dish, meal.servings, kids)] : [];
  });
}

/** 献立に入れる前に見る作り方（家族みんなで食べる量）。 */
export function recipeOfDish(state: AppState, catalog: Catalog, dishId: string): CookingRecipe | null {
  const dish = findDishIn(state.household, catalog, dishId);
  if (!dish) return null;
  return recipeFor(state.household, catalog, dish, servingsFor(state.household) || 1, kidServingsOf(eatingMembers(state.household)));
}
