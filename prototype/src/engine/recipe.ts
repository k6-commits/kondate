// 作り方：料理の手順と、食べる人数分の分量（料理モード・材料の一覧に使う）。
// 手順の文は data/recipes（料理マスタの料理だけ）。分量は、料理の材料（大人1人分）× 1人分の大きさの合計から毎回作る。
//
// 分量の書き方（台所で量れる形にする）
// - 大さじ1より少なければ小さじ、小さじ3以上は大さじ。1より少ない量は 1/4・1/3・1/2・2/3・3/4。ごく少ないものは「少々」。
//   大さじ5以上には「約100ml」と目安を添える。
// - g は 10g より少なければ1g、50g までは5g、それより多ければ10g きざみ。野菜・きのこなどには「約1/4玉」と目安を添える。
// - 個・本・丁は、1より少なければ1/4きざみ、3までは半分きざみ、それより多ければ整数。魚の切り身・卵・皮などは分けない（足りなくしない）。
// - 米は合。水は、60ml より少なければ大さじ。
// - 辛みのもと（食材の hot）は、子どもの分を取り分けてから入れるので、大人の分だけの量にする（家族全員の量を、減った鍋に入れると辛すぎる）。
import type { AppState, Catalog, Dish, DishIngredient, Household, Ingredient, MealSwap, Member, PlannedMeal, Unit } from './types';
import { UNIT_LABEL } from './types';
import { eatingMembers, everyoneOut, findDishIn, hasKids, ingredientsOf, servingsFor, withMealSwaps } from './context';
import { hasPersonal, portionOf } from './body';
import { DRY_PER_COOKED, dryToGo, platingOn } from './intake';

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
  /** 量のもと（1人分の大きさの合計）。 */
  servings: number;
  ingredients: RecipeAmount[];
  /** 手順。空なら、作り方がない（自由入力の定番・材料を変えた定番）。 */
  steps: CookingStep[];
  /** その日だけ替えた材料（「いまある物で作る」）。to が null の物は、入れずに作る。替えていなければ、ない。 */
  swaps?: { from: string; to: string | null }[];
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
  if (i.counter === '合' && i.per) return `${halves(dryToGo(amount))}合`;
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

const shortNameOf = (name: string): string => name.replace(/（.*?）/g, '');

// ---------------------------------------------------------------------------
// 材料を替えて作るときの、手順の文（「いまある物で作る」。DESIGN.md 3-21）
// ---------------------------------------------------------------------------

/** 手順の文に出てくる、食材の呼び方（長い順。「トマト缶」を「トマト」と読まないため）。 */
const foodWordsOf = new WeakMap<Catalog, { word: string; ids: Set<string> }[]>();
function foodWords(catalog: Catalog): { word: string; ids: Set<string> }[] {
  let list = foodWordsOf.get(catalog);
  if (!list) {
    const byWord = new Map<string, Set<string>>();
    for (const i of catalog.ingredients) {
      for (const word of [shortNameOf(i.name), ...i.aliases, ...(i.genericAliases ?? [])]) {
        if (word) byWord.set(word, (byWord.get(word) ?? new Set()).add(i.id));
      }
    }
    list = [...byWord].map(([word, ids]) => ({ word, ids })).sort((a, b) => b.word.length - a.word.length);
    foodWordsOf.set(catalog, list);
  }
  return list;
}

/** 文を、食材の呼び方と、そのほかの部分に分ける。 */
function splitFoods(catalog: Catalog, text: string): { text: string; ids?: Set<string> }[] {
  const out: { text: string; ids?: Set<string> }[] = [];
  const words = foodWords(catalog);
  let rest = '';
  for (let at = 0; at < text.length; ) {
    const hit = words.find((w) => text.startsWith(w.word, at));
    if (!hit) {
      rest += text[at];
      at += 1;
      continue;
    }
    if (rest) out.push({ text: rest });
    rest = '';
    out.push({ text: hit.word, ids: hit.ids });
    at += hit.word.length;
  }
  if (rest) out.push({ text: rest });
  return out;
}

const MEAT_WORD: Partial<Record<Ingredient['kind'], string>> = { chicken: '鶏肉', pork: '豚肉', beef: '牛肉' };

/**
 * 文の中の食材 from の名前を、代わりに使う to の名前にする。to もその言葉で呼べるとき（ひき肉・豚肉・「絹ごし豆腐」の豆腐など）は、
 * そのまま。「牛肉」のような肉の種類は「豚肉」にする。say は、下ごしらえが違う物の言いかえ。
 */
function renameFood(catalog: Catalog, text: string, from: Ingredient, to: Ingredient, say: readonly (readonly [string, string])[]): string {
  const [fromName, toName] = [shortNameOf(from.name), shortNameOf(to.name)];
  const word = (x: { text: string; ids?: Set<string> }): string => {
    if (!x.ids?.has(from.id) || x.ids.has(to.id)) return x.text;
    if (x.text === MEAT_WORD[from.kind]) return MEAT_WORD[to.kind] ?? toName;
    return x.text !== fromName && toName.includes(x.text) ? x.text : toName;
  };
  const renamed = splitFoods(catalog, text).map(word).join('');
  return renamed === text ? text : say.reduce((t, [a, b]) => t.replaceAll(a, b), renamed);
}

/** 牛肉のかわりに豚肉や鶏肉を使うときに、火にかける手順に添えるひとこと。 */
const COOK_THROUGH = '赤いところがなくなるまで、しっかり火を通す。';

/**
 * 入れない物のことだけを言う手順か（「小ねぎを小口切りにする」「大根おろしをそえる」）。その手順は出さない。
 * 「長ねぎを入れ、落としぶたをして8分煮る」「キャベツをそえて、盛りつける」のように、ほかの物にもかかわる手順は残す。
 */
function onlyAbout(catalog: Catalog, text: string, use: readonly { ingredientId: string }[], inDish: ReadonlySet<string>, out: ReadonlySet<string>): boolean {
  if (/を(入れ|加え)|盛りつけ|器に盛/.test(text) || use.some((u) => !out.has(u.ingredientId))) return false;
  const parts = splitFoods(catalog, text.replace(/^小口切りの/, ''));
  const said = parts.filter((x) => x.ids && [...x.ids].some((id) => inDish.has(id)));
  return !!parts[0]?.ids && said.includes(parts[0]) && said.every((x) => [...x.ids!].some((id) => out.has(id)));
}

// ---------------------------------------------------------------------------
// 作り方
// ---------------------------------------------------------------------------

function amountOf(catalog: Catalog, di: DishIngredient, servings: number, share = 1): RecipeAmount {
  const i = catalog.ingredientById.get(di.ingredientId);
  const total = di.amount * servings * share;
  // マスタにない食材（自由入力の定番の材料）は、名前と数だけ出す。
  if (!i) return { ingredientId: di.ingredientId, name: di.ingredientId, shortName: di.ingredientId, amount: '' };
  return { ingredientId: i.id, name: i.name, shortName: shortNameOf(i.name), amount: amountText(i, total) };
}

/** 子ども（幼児・小学生）の分の量。0 なら、子どもは食べない。 */
const kidServingsOf = (eating: Member[]): number => eating.filter((m) => hasKids([m])).reduce((sum, m) => sum + portionOf(m), 0);

/**
 * 料理の作り方を、人数分の量で作る。servings：食べる人みんなの量。kidServings：そのうち子どもの分（0 より多ければ、子どもの分の手順・
 * ひとことを入れる）。
 * 「うちの材料メモ」で材料の種類を変えた定番と、自由入力の定番は、手順を出さない（書いてある手順と材料が合わないので。
 * 除外に合わせて材料を抜いた料理に、その材料を使う手順を見せないため）。
 * swaps：その日だけ材料を替えて作る物（PlannedMeal.swaps）。手順の文と量を、代わりの食材に直し、入れない物の手順は出さない。
 * rice：米の量（g。1人ずつのごはんの量を決めている日のカレー・丼。盛りつけの合計に合わせる）。
 */
export function recipeFor(
  household: Household,
  catalog: Catalog,
  dish: Dish,
  servings: number,
  kidServings: number,
  swaps: readonly MealSwap[] = [],
  rice?: number,
): CookingRecipe {
  const kids = kidServings > 0;
  const original = ingredientsOf(household, dish);
  const byId = new Map(original.map((x) => [x.ingredientId, x]));
  const source = catalog.recipes.get(dish.id) ?? [];
  const fits = catalog.dishById.has(dish.id) && dish.ingredients.length === byId.size && dish.ingredients.every((x) => byId.has(x.ingredientId));

  // 材料を替える物。もとの食材の id → 代わりの食材（null は、入れない）。
  const mine = new Map(swaps.filter((x) => x.dishId === dish.id && byId.has(x.from)).map((x) => [x.from, x.to]));
  const out = new Set([...mine].filter(([, to]) => to === null).map(([from]) => from));
  const items = mine.size > 0 ? withMealSwaps(household, dish, swaps).ingredients : original;
  const nameOf = (id: string) => shortNameOf(catalog.ingredientById.get(id)?.name ?? id);
  const renames = [...mine].flatMap(([fromId, to]) => {
    const from = catalog.ingredientById.get(fromId);
    const by = to ? catalog.ingredientById.get(to.ingredientId) : undefined;
    if (!from || !by) return [];
    const say = catalog.dishById.get(dish.id)?.ingredients.find((x) => x.ingredientId === fromId)?.instead?.find((x) => x.ingredientId === by.id)?.say;
    const raw = from.kind === 'beef' && (by.kind === 'pork' || by.kind === 'chicken');
    return [{ raw, reword: (text: string) => renameFood(catalog, text, from, by, say ?? []) }];
  });
  const reworded = (text: string) => renames.reduce((t, r) => r.reword(t), text);
  const cookThrough = (text: string): string[] =>
    /炒め|焼|煮|揚げ/.test(text) && renames.some((r) => r.raw && r.reword(text) !== text) ? [COOK_THROUGH] : [];
  /** その手順で、入れない物（「小ねぎは、なしで作ります」）。 */
  const without = (text: string, use: readonly { ingredientId: string }[]): string[] => {
    if (out.size === 0) return [];
    const said = splitFoods(catalog, text);
    const names = [...out].filter((id) => use.some((u) => u.ingredientId === id) || said.some((x) => x.ids?.has(id))).map(nameOf);
    return names.length > 0 ? [`${names.join('と')}は、なしで作ります。`] : [];
  };

  const inDish = new Set(byId.keys());
  const shown = fits ? source.filter((s) => (kids || !s.kids) && !(out.size > 0 && onlyAbout(catalog, s.text, s.use, inDish, out))) : [];
  // 子どもの分を取り分けたあとに入れる辛みは、大人の分だけ（子どもだけで食べる日は、減らしようがないのでそのまま）。
  const forAdults = servings - kidServings;
  const hotServings = shown.some((s) => s.kids) && forAdults > 0.05 ? forAdults : servings;
  const sized = (di: DishIngredient, share = 1): RecipeAmount =>
    di.ingredientId === 'rice' && rice !== undefined
      ? amountOf(catalog, { ...di, amount: rice }, 1, share)
      : amountOf(catalog, di, catalog.ingredientById.get(di.ingredientId)?.hot ? hotServings : servings, share);
  const used = new Map<string, number>();
  const steps = shown.map((s): CookingStep => {
    const step: CookingStep = {
      text: reworded(s.text),
      use: s.use.flatMap((u) => {
        const di = mine.has(u.ingredientId) ? mine.get(u.ingredientId) : byId.get(u.ingredientId);
        if (!di) return [];
        const before = used.get(u.ingredientId) ?? 0;
        used.set(u.ingredientId, before + u.share);
        const amount = sized(di, u.share);
        if (u.share < 1) amount.part = partText(u.share, before > 0 && before + u.share > 0.98);
        return [amount];
      }),
      kids: s.kids ?? false,
      tips: [...[s.tip, kids ? s.kidTip : undefined].filter((t): t is string => t !== undefined).map(reworded), ...cookThrough(s.text), ...without(s.text, s.use)],
    };
    if (s.minutes !== undefined) step.minutes = s.minutes;
    if (s.water !== undefined) step.water = volume(s.water * servings);
    return step;
  });

  const recipe: CookingRecipe = {
    dishId: dish.id,
    name: dish.name,
    minutes: dish.minutes,
    servings,
    ingredients: items.map((di) => sized(di)),
    steps,
  };
  if (mine.size > 0) recipe.swaps = [...mine].map(([from, to]) => ({ from: nameOf(from), to: to && nameOf(to.ingredientId) }));
  return recipe;
}

/** その日の献立の料理の作り方（主菜・副菜・汁物の順）。みんな外で食べる日・献立にない料理は出さない。 */
export function recipesOfMeal(state: AppState, catalog: Catalog, meal: PlannedMeal): CookingRecipe[] {
  if (everyoneOut(state.household, meal)) return [];
  const kids = kidServingsOf(eatingMembers(state.household, meal.absentMemberIds));
  const plating = hasPersonal(state.household) ? platingOn(state, catalog, meal) : null;
  return meal.dishIds.flatMap((id) => {
    const dish = findDishIn(state.household, catalog, id);
    const rice = plating && plating.riceDishId === id ? plating.rice * DRY_PER_COOKED : undefined;
    return dish ? [recipeFor(state.household, catalog, dish, meal.servings, kids, meal.swaps, rice)] : [];
  });
}

/** 献立に入れる前に見る作り方（家族みんなで食べる量）。swaps：材料を替えて作る物（「いまある物で作る」）。 */
export function recipeOfDish(state: AppState, catalog: Catalog, dishId: string, swaps: readonly MealSwap[] = []): CookingRecipe | null {
  const dish = findDishIn(state.household, catalog, dishId);
  if (!dish) return null;
  return recipeFor(state.household, catalog, dish, servingsFor(state.household) || 1, kidServingsOf(eatingMembers(state.household)), swaps);
}
