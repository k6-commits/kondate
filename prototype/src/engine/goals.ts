// 目的（ダイエット・筋トレ・健康）に合う料理を、少しだけ選びやすくする。
// 安全・旬・同じ料理を続けない決まりは変えない。点の差は、定番（3点）や家族の反応より小さくする（いちばん大きくて 1.5点）。
import type { Catalog, Dish, DishRole, Goal, Member, Nutrients } from './types';
import { NO_NUTRIENTS, addNutrients, timesNutrients } from './nutrition';
import { isPersonal } from './body';

const LIMIT = 1.5;
type Key = 'kcal' | 'protein' | 'salt' | 'veg' | 'fiber';

/** 目的ごとの、よい向き（重みの合計は 1）。 */
const WEIGHTS: Record<Exclude<Goal, 'keep'>, Partial<Record<Key, number>>> = {
  slim: { kcal: -0.7, protein: 0.3 },
  build: { protein: 1 },
  health: { salt: -0.5, veg: 0.3, fiber: 0.2 },
};

/** 献立の理由に書く言葉（だれの目的かは書かない）。 */
const REASON: Record<Exclude<Goal, 'keep'>, string> = { slim: '軽めの料理', build: 'たんぱく質が多め', health: '塩分ひかえめ・野菜多め' };

/** 主食を除いた、大人1人分の栄養（丼・めんと、ごはんを別に盛る料理を、同じ物差しで比べるため）。 */
function sideNutrients(catalog: Catalog, dish: Dish): Nutrients {
  return addNutrients(
    ...dish.ingredients.map((di) => {
      const i = catalog.ingredientById.get(di.ingredientId);
      if (!i?.nutrition || i.kind === 'grain' || i.kind === 'noodle') return NO_NUTRIENTS;
      return timesNutrients(i.nutrition, (di.amount * (di.eaten ?? 1)) / i.nutrition.per);
    }),
  );
}

interface Stats {
  mean: Nutrients;
  sd: Nutrients;
}
const cache = new WeakMap<Catalog, Map<DishRole, Stats>>();

function statsOf(catalog: Catalog, role: DishRole): Stats {
  let byRole = cache.get(catalog);
  if (!byRole) cache.set(catalog, (byRole = new Map()));
  let stats = byRole.get(role);
  if (!stats) {
    const rows = catalog.dishes.filter((d) => d.role === role).map((d) => sideNutrients(catalog, d));
    const n = Math.max(1, rows.length);
    const mean = timesNutrients(addNutrients(...rows), 1 / n);
    const sd = { ...NO_NUTRIENTS };
    for (const k of Object.keys(sd) as (keyof Nutrients)[]) sd[k] = Math.sqrt(rows.reduce((s, r) => s + (r[k] - mean[k]) ** 2, 0) / n);
    stats = { mean, sd };
    byRole.set(role, stats);
  }
  return stats;
}

/** その料理が、その目的にどれくらい合うか（平均の料理が 0。およそ −2〜2）。 */
export function goalFit(catalog: Catalog, dish: Dish, goal: Goal): number {
  if (goal === 'keep' || dish.ingredients.length === 0) return 0;
  const { mean, sd } = statsOf(catalog, dish.role);
  const n = sideNutrients(catalog, dish);
  return Object.entries(WEIGHTS[goal]).reduce((sum, [k, w]) => sum + (sd[k as Key] > 0 ? (w * (n[k as Key] - mean[k as Key])) / sd[k as Key] : 0), 0);
}

/** 食べる人の目的から、その料理に足す点と、理由の言葉。目的のある人がいなければ 0。 */
export function goalTilt(catalog: Catalog, dish: Dish, eaters: readonly Member[]): { score: number; reason?: string } {
  const goals = eaters.filter(isPersonal).map((m) => m.body.goal).filter((g): g is Exclude<Goal, 'keep'> => g !== 'keep');
  if (goals.length === 0) return { score: 0 };
  const fits = goals.map((g) => goalFit(catalog, dish, g));
  const mean = fits.reduce((a, b) => a + b, 0) / fits.length;
  // 1人だけの目的でも効くように、人数の割合の平方根をかける（4人のうち1人なら半分）。
  const score = LIMIT * Math.tanh(mean) * Math.sqrt(goals.length / eaters.length);
  const best = fits.indexOf(Math.max(...fits));
  return fits[best] >= 0.8 && score > 0 ? { score, reason: REASON[goals[best]] } : { score };
}
