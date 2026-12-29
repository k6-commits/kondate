// 食材と料理の栄養。数字は国の食品成分表から作った表（table.ts）で、料理は材料の合計。
import type { Dish, Ingredient } from '../../engine/types';
import { EATEN, MIXED_RICE } from './eaten';
import { NUTRITION } from './table';

/** 食材に、栄養を付ける。 */
export function withNutrition(i: Ingredient): Ingredient {
  const n = NUTRITION[i.id];
  return n && !i.nutrition ? { ...i, nutrition: n } : i;
}

/** 料理の材料に、口に入る割合（揚げ油など、残る物だけ）を付ける。ごはんを混ぜて作る料理には、そのしるしも。 */
export function withEaten(d: Dish): Dish {
  const eaten = EATEN[d.id];
  const next: Dish = MIXED_RICE.has(d.id) ? { ...d, mixedRice: true } : d;
  if (!eaten) return next;
  return { ...next, ingredients: d.ingredients.map((di) => (eaten[di.ingredientId] === undefined ? di : { ...di, eaten: eaten[di.ingredientId] })) };
}

export { EATEN, MIXED_RICE, NUTRITION };
export { QUICK_NUTRITION } from './table';
