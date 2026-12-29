import type { AllergenInfo, Catalog, Dish, Ingredient, QuickFood, RecipeStep } from '../engine/types';
import { ALLERGENS } from './allergens';
import { INGREDIENTS } from './ingredients';
import { DISHES } from './dishes';
import { WORLD_DISHES, WORLD_INGREDIENTS } from './world';
import { EXTRA_DISHES, EXTRA_INGREDIENTS } from './extras';
import { PRICES } from './prices';
import { COUNTERS } from './counters';
import { withEaten, withNutrition } from './nutrition';
import { QUICK_FOODS } from './quick';
import { RECIPES } from './recipes';
import { OPTIONAL, RARE_PANTRY, withSwaps } from './swaps';

/**
 * 料理・食材のマスタから Catalog を作る。extras は夕食のほかの食事（朝ごはん・お弁当・家の昼）。夕食の献立と読み取りには使わない。
 * recipes は作り方（料理の id → 手順）。quick は「食べた物」で選ぶ食べ物。
 */
export function buildCatalog(
  dishes: Dish[],
  ingredients: Ingredient[],
  allergens: AllergenInfo[] = ALLERGENS,
  extras: Dish[] = [],
  recipes: ReadonlyMap<string, RecipeStep[]> = new Map(),
  quick: readonly QuickFood[] = [],
): Catalog {
  return {
    dishes,
    ingredients,
    allergens,
    dishById: new Map(dishes.map((d) => [d.id, d])),
    ingredientById: new Map(ingredients.map((i) => [i.id, i])),
    extras,
    extraById: new Map(extras.map((d) => [d.id, d])),
    recipes,
    quick: new Map(quick.map((f) => [f.id, f])),
  };
}

/** 値段の目安を付ける（食材に書いてあればそれを、なければ prices.ts の表を使う）。 */
function withPrice(i: Ingredient): Ingredient {
  if (i.price) return i;
  const p = PRICES[i.id];
  return p ? { ...i, price: p } : i;
}

/** 数え方（「切れ」「本」「玉」。作り方の分量の書き方に使う）を付ける。 */
function withCounter(i: Ingredient): Ingredient {
  const c = COUNTERS[i.id];
  return c ? { ...i, ...c } : i;
}

/** 家にないことが多い調味料のしるし（「いまある物で作る」で使う）を付ける。 */
function withRare(i: Ingredient): Ingredient {
  return RARE_PANTRY.has(i.id) ? { ...i, rare: true } : i;
}

/** 標準の食材と、世界の料理・朝ごはん・お弁当のための食材。値段の目安・数え方・栄養つき。 */
export const ALL_INGREDIENTS: Ingredient[] = [...INGREDIENTS, ...WORLD_INGREDIENTS, ...EXTRA_INGREDIENTS]
  .map(withPrice)
  .map(withCounter)
  .map(withRare)
  .map(withNutrition);
const INGREDIENT_BY_ID = new Map(ALL_INGREDIENTS.map((i) => [i.id, i]));
/**
 * 標準の料理（日本の家庭の定番）と、世界の料理（world.ts）。材料には、なくても作れるしるしと、代わりに使える物（swaps.ts）、
 * 口に入る割合（nutrition）を付ける。
 */
export const ALL_DISHES: Dish[] = [...DISHES, ...WORLD_DISHES].map((d) => withEaten(withSwaps(d, INGREDIENT_BY_ID)));
/** 夕食のほかの食事（朝ごはん・お弁当・家の昼）。 */
export const ALL_EXTRAS: Dish[] = EXTRA_DISHES.map(withEaten);

/** アプリで使う標準の料理マスタ・食材マスタ。 */
export const defaultCatalog: Catalog = buildCatalog(ALL_DISHES, ALL_INGREDIENTS, ALLERGENS, ALL_EXTRAS, RECIPES, QUICK_FOODS);

export { ALLERGENS, INGREDIENTS, DISHES, WORLD_DISHES, WORLD_INGREDIENTS, EXTRA_DISHES, EXTRA_INGREDIENTS, PRICES, COUNTERS, RECIPES, OPTIONAL };
export { DEMO_ONBOARDING } from './demo';
