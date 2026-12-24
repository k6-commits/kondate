// 料理の特ちょうを、材料とタグから数える：野菜の量、さっぱり度、揚げ物・麺・カレーなどの種類。
// 「今週のおすすめ」で、書いてもらった希望（「もっとさっぱり」「野菜を増やして」）に合う料理をさがすときに使う。
// 栄養や健康の評価ではない（画面でも、そう見える言い方はしない）。
import type { Catalog, Dish, DishIngredient, Household } from './types';
import { ingredientsOf } from './context';

/** 1個・1本の野菜の重さのめやす（g）。g で量る野菜は、量をそのまま使う。 */
const PIECE_GRAMS: Record<string, number> = {
  onion: 200, new_onion: 200, carrot: 150, potato: 150, turnip: 80, cucumber: 100, tomato: 150, cherry_tomato: 12, eggplant: 80,
  green_pepper: 35, paprika: 150, bitter_melon: 250, zucchini: 200, okra: 10, corn: 150, myoga: 15, shiso: 1, shiitake: 15, avocado: 140,
};
/** いも・豆・アボカドなど、野菜の仲間でも「野菜を増やして」では数えないもの（主食や油に近い）。 */
const STARCHY = new Set(['potato', 'sweet_potato', 'taro', 'nagaimo', 'canned_corn', 'corn', 'edamame', 'garlic', 'ginger']);

const amountOf = (ings: readonly DishIngredient[], id: string) => ings.find((i) => i.ingredientId === id)?.amount ?? 0;

/** 1人分に入る野菜・きのこの量のめやす（g）。乾燥わかめ・ひじき・切り干し大根は、もどした量で数える。 */
export function vegetableGrams(dish: Dish, household: Household, catalog: Catalog): number {
  let sum = 0;
  for (const di of ingredientsOf(household, dish)) {
    const ing = catalog.ingredientById.get(di.ingredientId);
    if (!ing || STARCHY.has(ing.id)) continue;
    if (ing.id === 'kiriboshi' || ing.id === 'hijiki') sum += di.amount * 5;
    else if (ing.id === 'dried_wakame') sum += di.amount * 10;
    else if (ing.id === 'kimchi') sum += di.amount;
    else if (ing.kind === 'vegetable' || ing.kind === 'mushroom') sum += di.amount * (PIECE_GRAMS[ing.id] ?? 1);
  }
  return Math.round(sum);
}

const FRIED = ['揚げ物', '揚げ焼き'];
const has = (dish: Dish, ...tags: string[]) => tags.some((t) => dish.tags.includes(t));

export const isFried = (dish: Dish) => has(dish, ...FRIED) || /揚げ(?!出|びたし)|フライ|とんかつ|唐揚げ|から揚げ|天ぷら/.test(dish.name.replace(/厚揚げ|油揚げ|フライパン/g, ''));
export const isNoodle = (dish: Dish) =>
  has(dish, '麺', 'パスタ') || dish.ingredients.some((i) => ['udon', 'frozen_udon', 'chuka_men', 'yakisoba_men', 'pasta', 'somen', 'soba', 'rice_noodle'].includes(i.ingredientId));
export const isPasta = (dish: Dish) => has(dish, 'パスタ') || dish.ingredients.some((i) => i.ingredientId === 'pasta');
export const isCurry = (dish: Dish) => has(dish, 'カレー') || /カレー/.test(dish.name);
export const isPot = (dish: Dish) => has(dish, '鍋') || /鍋|チゲ/.test(dish.name);
/** 汁けの多い料理（スープ・汁のある麺・シチュー・鍋）。 */
export const isSoupy = (dish: Dish) => has(dish, 'soupy', 'スープ仕立て', '鍋') || dish.role === 'soup';
/** ごはんにのせる・ごはんがいっしょの料理（丼・カレー・炒飯など）。 */
export const isRiceBowl = (dish: Dish) => !isCurry(dish) && (has(dish, '丼') || dish.ingredients.some((i) => i.ingredientId === 'rice' && i.amount >= 60));
export const isGrilled = (dish: Dish) => has(dish, '焼くだけ', '焼き魚', '漬けて焼くだけ', '照り焼き', 'ホイル焼き');
export const isStewed = (dish: Dish) => has(dish, '煮物', '煮込み', '煮魚');

/** 脂や油の多さ（0 なら、ほとんどない。1 くらいで、こってり）。 */
function heaviness(dish: Dish, ings: readonly DishIngredient[]): number {
  const a = (id: string) => amountOf(ings, id);
  const oil = a('salad_oil') + a('olive_oil') + a('sesame_oil') + a('mayonnaise') + a('butter') / 12;
  let v = 0;
  if (isFried(dish)) v += 0.9;
  else if (oil >= 1.5) v += 0.4;
  else if (oil >= 1) v += 0.2;
  if (a('fresh_cream') >= 30 || a('coconut_milk') >= 100 || a('stew_roux') > 0) v += 0.8;
  else if (a('milk') >= 80) v += 0.2;
  if (a('butter') >= 5) v += 0.1;
  if (a('garlic') >= 0.5) v += 0.15;
  if (has(dish, '濃厚')) v += 0.3;
  if (a('cheese_pizza') >= 15 || a('parmesan') >= 1.5 || a('cheese_slice') > 0) v += 0.4;
  if (a('curry_roux') > 0) v += 0.6;
  else if (isCurry(dish)) v += 0.3;
  if (a('pork_belly') >= 70) v += 0.5;
  else if (a('pork_belly') + a('bacon') >= 30) v += 0.25;
  if (has(dish, '焼肉風', 'ボリューム', 'ごちそう')) v += 0.35;
  if (has(dish, '甘辛', 'ご飯がすすむ', '回鍋肉風', '甘酢')) v += 0.2;
  else if (a('sugar') >= 0.75 && a('soy_sauce') >= 0.5) v += 0.15;
  if (has(dish, 'ピリ辛')) v += 0.15;
  if (isNoodle(dish) && !isSoupy(dish)) v += 0.2;
  if (dish.protein === 'ground' || dish.protein === 'beef') v += 0.15;
  return v;
}

/** さっぱりさ（1 くらいで、さっぱり）。 */
function freshness(dish: Dish, ings: readonly DishIngredient[], vegetables: number): number {
  const a = (id: string) => amountOf(ings, id);
  let v = 0;
  if (has(dish, 'さっぱり') || /冷やし|冷しゃぶ/.test(dish.name)) v += 0.7;
  if (has(dish, 'やさしい味')) v += 0.4;
  if (has(dish, 'ヘルシー')) v += 0.25;
  if (dish.role === 'side' && has(dish, '火を使わない', '和え物')) v += 0.25;
  if (has(dish, '塩味', '焼き魚')) v += 0.25;
  if (has(dish, 'スープ仕立て') || isPot(dish)) v += 0.3;
  if (a('ponzu') > 0 || a('lemon') > 0 || a('vinegar') >= 0.5) v += 0.2;
  if (dish.protein === 'fish') v += 0.3;
  else if (dish.protein === 'seafood' || dish.protein === 'tofu') v += 0.25;
  else if (a('chicken_breast') + a('chicken_tender') >= 30) v += 0.2;
  if (vegetables >= 100) v += 0.2;
  else if (vegetables >= 60) v += 0.1;
  return v;
}

/** 食べたときの軽さ：−1（こってり）〜 1（さっぱり）。 */
export function lightness(dish: Dish, household: Household, catalog: Catalog): number {
  const ings = ingredientsOf(household, dish);
  const v = freshness(dish, ings, vegetableGrams(dish, household, catalog)) - heaviness(dish, ings);
  return Math.max(-1, Math.min(1, Math.round(v * 100) / 100));
}
