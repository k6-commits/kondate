// 栄養の合計（食材 → 料理 → 1食）。食材の数字は、国の食品成分表から（data/nutrition）。
import type { Catalog, Dish, DishRole, Household, Nutrients } from './types';
import { ingredientsOf } from './context';

export const NO_NUTRIENTS: Nutrients = { kcal: 0, protein: 0, fat: 0, carb: 0, fiber: 0, salt: 0, veg: 0 };
const KEYS = Object.keys(NO_NUTRIENTS) as (keyof Nutrients)[];

export function addNutrients(...list: readonly Nutrients[]): Nutrients {
  const sum = { ...NO_NUTRIENTS };
  for (const n of list) for (const k of KEYS) sum[k] += n[k];
  return sum;
}

export function timesNutrients(n: Nutrients, by: number): Nutrients {
  const out = { ...NO_NUTRIENTS };
  for (const k of KEYS) out[k] = n[k] * by;
  return out;
}

/** 料理の大人1人分の栄養。材料がわからない料理（自由入力の定番など）は、同じ役割の料理の平均。skip：数えない食材（別に盛るごはん）。 */
export function dishNutrients(household: Household, catalog: Catalog, dish: Dish, skip?: string): Nutrients {
  const items = ingredientsOf(household, dish).flatMap((di) => {
    const n = catalog.ingredientById.get(di.ingredientId)?.nutrition;
    return n ? [{ di, n }] : [];
  });
  if (items.length === 0) return typicalOf(catalog, dish.role);
  return addNutrients(
    ...items.filter(({ di }) => di.ingredientId !== skip).map(({ di, n }) => timesNutrients(n, (di.amount * (di.eaten ?? 1)) / n.per)),
  );
}

const typical = new WeakMap<Catalog, Map<DishRole, Nutrients>>();

/** 同じ役割の料理の平均（主食の入った料理は除く）。 */
function typicalOf(catalog: Catalog, role: DishRole): Nutrients {
  let map = typical.get(catalog);
  if (!map) typical.set(catalog, (map = new Map()));
  let mean = map.get(role);
  if (!mean) {
    const rows = [...catalog.dishes, ...catalog.extras]
      .filter((d) => d.role === role && staplesOf(catalog, d) < STAPLE_CARB)
      .map((d) => d.ingredients.map((di) => [di, catalog.ingredientById.get(di.ingredientId)?.nutrition] as const))
      .map((items) => addNutrients(...items.map(([di, n]) => (n ? timesNutrients(n, (di.amount * (di.eaten ?? 1)) / n.per) : NO_NUTRIENTS))));
    mean = rows.length > 0 ? timesNutrients(addNutrients(...rows), 1 / rows.length) : NO_NUTRIENTS;
    map.set(role, mean);
  }
  return mean;
}

/** 主食（ごはん・めん・パン）の入った料理とみる、主食の炭水化物の量（大人1人分 g）。 */
export const STAPLE_CARB = 35;

/** 料理に入っている主食（穀物・めん）の炭水化物の量（大人1人分 g）。 */
export function staplesOf(catalog: Catalog, dish: Dish): number {
  return dish.ingredients.reduce((sum, di) => {
    const i = catalog.ingredientById.get(di.ingredientId);
    if (!i?.nutrition || (i.kind !== 'grain' && i.kind !== 'noodle')) return sum;
    return sum + (i.nutrition.carb * di.amount) / i.nutrition.per;
  }, 0);
}
