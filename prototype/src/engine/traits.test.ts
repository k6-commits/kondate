// 料理の性質（さっぱり・こってり、野菜の量、揚げ物・麺など）：「もっとさっぱり」「野菜を増やして」で比べる数。
import { describe, expect, it } from 'vitest';
import { defaultCatalog as catalog } from '../data';
import type { Dish } from './index';
import { createInitialState } from './index';
import { demoInput } from './__fixtures__/catalog';
import { isCurry, isFried, isGrilled, isNoodle, isPasta, isPot, isRiceBowl, isSoupy, isStewed, lightness, vegetableGrams } from './traits';

const { household } = createInitialState(demoInput(), catalog, '2027-01-18');
const named = (name: string): Dish => {
  const d = catalog.dishes.find((x) => x.name === name);
  if (!d) throw new Error(`料理がない：${name}`);
  return d;
};
const light = (name: string) => lightness(named(name), household, catalog);
const vegetables = (name: string) => vegetableGrams(named(name), household, catalog);

describe('料理の種類', () => {
  it.each([
    ['揚げ物', isFried, ['鶏の唐揚げ', 'アジフライ'], ['鮭の塩焼き', '肉じゃが', '豚の生姜焼き']],
    ['焼いた料理', isGrilled, ['鮭の塩焼き', 'さばの塩焼き'], ['さばの味噌煮', '鶏の唐揚げ']],
    ['煮た料理', isStewed, ['さばの味噌煮', '肉じゃが'], ['鮭の塩焼き', '鶏の唐揚げ']],
    ['麺', isNoodle, ['パッタイ', 'ソース焼きそば'], ['カレーライス', 'ビビンバ']],
    ['パスタ', isPasta, ['カルボナーラ', 'ボンゴレビアンコ'], ['パッタイ', '鶏肉ときのこのリゾット']],
    ['カレー', isCurry, ['カレーライス', 'バターチキンカレー', 'グリーンカレー'], ['ハンバーグ', '麻婆豆腐']],
    ['鍋', isPot, ['豚バラと白菜のミルフィーユ鍋'], ['肉じゃが', '豆腐ステーキ']],
    ['汁物', isSoupy, ['豆腐とわかめの味噌汁', 'ミネストローネ'], ['グリーンサラダ', '鮭の塩焼き']],
    ['ごはんに乗せる料理', isRiceBowl, ['牛丼', 'ビビンバ'], ['タコス', '鮭の塩焼き']],
  ] as [string, (d: Dish) => boolean, string[], string[]][])('%s', (_, test, yes, no) => {
    expect(yes.filter((x) => !test(named(x)))).toEqual([]);
    expect(no.filter((x) => test(named(x)))).toEqual([]);
  });
});

describe('さっぱり度（−1〜1）', () => {
  it('どの料理も、−1〜1の数になる', () => {
    for (const d of catalog.dishes) {
      const v = lightness(d, household, catalog);
      expect(v, d.name).toBeGreaterThanOrEqual(-1);
      expect(v, d.name).toBeLessThanOrEqual(1);
    }
  });

  it('焼き魚や塩炒めは、揚げ物・カレー・クリームの料理より、さっぱりしている', () => {
    for (const a of ['鮭の塩焼き', '鶏むねとブロッコリーの塩炒め', '豆腐ステーキ']) {
      for (const b of ['鶏の唐揚げ', 'アジフライ', 'カレーライス', 'クリームシチュー', 'カルボナーラ']) expect(light(a), `${a}・${b}`).toBeGreaterThan(light(b));
    }
  });
});

describe('野菜の量（1人分の g）', () => {
  it('野菜の多い料理ほど大きい', () => {
    expect(vegetables('鮭の塩焼き')).toBeLessThan(vegetables('肉じゃが'));
    expect(vegetables('たたききゅうり')).toBeGreaterThan(40);
    expect(vegetables('豆腐とわかめの味噌汁')).toBeLessThan(vegetables('豚汁'));
  });
});
