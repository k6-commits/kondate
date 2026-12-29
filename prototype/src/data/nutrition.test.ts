import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import type { Dish, Household } from '../engine/types';
import { dishNutrients, staplesOf, STAPLE_CARB } from '../engine/nutrition';
import { defaultCatalog } from '.';
import { EATEN, MIXED_RICE, NUTRITION, QUICK_NUTRITION } from './nutrition';
import { QUICK_FOODS } from './quick';

const catalog = defaultCatalog;
const household = { members: [], favorites: [], customDishes: [] } as unknown as Household;
const all: Dish[] = [...catalog.dishes, ...catalog.extras];
const of = (id: string) => dishNutrients(household, catalog, (catalog.dishById.get(id) ?? catalog.extraById.get(id)) as Dish);

describe('食材の栄養（食品成分表から）', () => {
  it('どの食材にもある。表にだけある食材はない', () => {
    expect(catalog.ingredients.filter((i) => !i.nutrition).map((i) => i.id)).toEqual([]);
    expect(Object.keys(NUTRITION).filter((id) => !catalog.ingredientById.has(id))).toEqual([]);
  });
  it('作り直すためのプログラムがある', () => {
    expect(existsSync(new URL('../../scripts/nutrition/make_nutrition.py', import.meta.url))).toBe(true);
  });
  it('kcal は、たんぱく質・脂質・炭水化物から計算した値と、大きくは離れない', () => {
    // お酒・酢・だし・こんにゃく・海藻などは、ほかの成分が多いので、離れる。カロリーの多い食材だけを見る。
    for (const i of catalog.ingredients) {
      const n = i.nutrition;
      if (!n || ['sake', 'mirin', 'red_wine', 'white_wine', 'hijiki', 'wakame', 'nori', 'curry_powder', 'pepper'].includes(i.id)) continue;
      const atwater = n.protein * 4 + n.fat * 9 + n.carb * 4;
      if (n.kcal < 40 || atwater < 40) continue;
      expect(n.kcal / atwater, i.id).toBeGreaterThan(0.72);
      expect(n.kcal / atwater, i.id).toBeLessThan(1.2);
    }
  });
});

describe('料理の栄養', () => {
  it('口に入る割合は、ある料理のある材料だけに書いてある', () => {
    for (const [id, items] of Object.entries(EATEN)) {
      const dish = all.find((d) => d.id === id);
      expect(dish, id).toBeDefined();
      for (const [ing, share] of Object.entries(items)) {
        expect(dish?.ingredients.find((x) => x.ingredientId === ing)?.eaten, `${id} ${ing}`).toBe(share);
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThan(1);
      }
    }
    for (const id of MIXED_RICE) expect(all.find((d) => d.id === id)?.mixedRice, id).toBe(true);
    expect(all.filter((d) => d.mixedRice && !d.ingredients.some((x) => x.ingredientId === 'rice'))).toEqual([]);
  });

  it('どの料理も、1人分としてありそうな値', () => {
    const range: Record<Dish['role'], [number, number]> = {
      main: [90, 900], side: [5, 260], soup: [10, 210], raku: [140, 620], breakfast: [240, 500], bento: [380, 660], lunch: [320, 760],
    };
    for (const d of all) {
      const n = dishNutrients(household, catalog, d);
      expect(n.kcal, `${d.id} kcal`).toBeGreaterThan(range[d.role][0]);
      expect(n.kcal, `${d.id} kcal`).toBeLessThan(range[d.role][1]);
      expect(n.salt, `${d.id} 塩`).toBeLessThan(5.2);
      expect(n.protein, `${d.id} たんぱく質`).toBeLessThan(40);
      expect(n.veg, `${d.id} 野菜`).toBeLessThan(260);
    }
  });

  // 食品成分表には、できあがった料理（18類）の値もある。材料から足した値と、だいたい合うか（1人分の大きさは見当）。
  it.each([
    ['chicken_shioyaki', 240, 360], // 11222 鶏もも皮つき・焼き 220kcal/100g（120gは、焼くと約75g）と、皮の脂
    ['karaage', 250, 400], // 11289 から揚げ 307kcal/100g
    ['tonkatsu', 430, 600], // 11276 とんかつ 429kcal/100g
    ['curry_rice', 600, 850], // 18041 ポークカレー 116kcal/100g＋ごはん
    ['gyudon', 550, 800],
    ['potato_salad', 130, 240],
    ['hijiki_ni', 60, 120], // 18037 ひじきのいため煮 75kcal/100g
    ['miso_tofu_wakame', 30, 80],
  ])('%s は %i〜%i kcal', (id, from, to) => {
    expect(of(id as string).kcal).toBeGreaterThan(from as number);
    expect(of(id as string).kcal).toBeLessThan(to as number);
  });

  it('揚げ油・塩もみの塩・めんをゆでる塩は、残る分を数えない', () => {
    const raw = (id: string) => dishNutrients(household, catalog, { ...(catalog.dishById.get(id) as Dish), ingredients: (catalog.dishById.get(id) as Dish).ingredients.map(({ eaten: _, ...x }) => x) });
    expect(raw('karaage').kcal - of('karaage').kcal).toBeGreaterThan(150);
    expect(raw('hakusai_asazuke').salt / of('hakusai_asazuke').salt).toBeGreaterThan(1.6);
    expect(of('vongole_bianco').salt).toBeLessThan(2);
  });

  it('材料のわからない料理は、同じ役割の料理の平均。「うちの材料メモ」があれば、その材料で', () => {
    const custom: Dish = { ...(catalog.dishById.get('karaage') as Dish), id: 'custom_1', ingredients: [], custom: true };
    const n = dishNutrients(household, catalog, custom);
    expect(n.kcal).toBeGreaterThan(280);
    expect(n.kcal).toBeLessThan(400);
    const mine = { ...household, favorites: [{ dishId: 'karaage', overrides: [{ ingredientId: 'chicken_breast', amount: 100 }] }] } as Household;
    expect(dishNutrients(mine, catalog, catalog.dishById.get('karaage') as Dish).kcal).toBeLessThan(of('karaage').kcal);
  });

  it('主食の入った料理がわかる', () => {
    const staple = (id: string) => staplesOf(catalog, catalog.dishById.get(id) as Dish) >= STAPLE_CARB;
    for (const id of ['curry_rice', 'gyudon', 'carbonara', 'beef_pho', 'tacos', 'yakisoba', 'okonomiyaki', 'tamago_udon']) expect(staple(id), id).toBe(true);
    for (const id of ['karaage', 'nikujaga', 'gyoza', 'cha_gio', 'nama_harumaki', 'kaisen_chijimi', 'salmon_shioyaki']) expect(staple(id), id).toBe(false);
  });
});

describe('手早く選ぶ食べ物', () => {
  it('id は1つずつ。名前は6文字まで。どの食事にも6つ以上', () => {
    expect(new Set(QUICK_FOODS.map((f) => f.id)).size).toBe(QUICK_FOODS.length);
    for (const f of QUICK_FOODS) expect(f.name.length, f.name).toBeLessThanOrEqual(6);
    for (const slot of ['breakfast', 'lunch', 'snack', 'dinner'] as const) expect(QUICK_FOODS.filter((f) => f.slots.includes(slot)).length, slot).toBeGreaterThanOrEqual(6);
    for (const f of QUICK_FOODS) expect(f.kcal, f.id).toBeGreaterThan(50);
  });
  it('表にある食べ物は、ぜんぶ使っている', () => {
    const ids = new Set([...QUICK_FOODS.map((f) => f.id), 'rice']);
    expect(Object.keys(QUICK_NUTRITION).filter((id) => !ids.has(id))).toEqual([]);
  });
});
