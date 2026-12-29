// 「食べた物」で、絵から選ぶ食べ物（献立にない食事・間食）。栄養は食品成分表から（nutrition/table.ts）で、1人分のふつうの量。
import type { EatSlot, QuickFood } from '../engine/types';
import { QUICK_NUTRITION } from './nutrition/table';

type QuickId = Exclude<keyof typeof QUICK_NUTRITION, 'rice'>;

const food = (id: QuickId, name: string, slots: readonly EatSlot[], more: Partial<QuickFood> = {}): QuickFood => {
  const { kcal, protein, fat, carb, fiber, salt, veg } = QUICK_NUTRITION[id];
  return { id, name, slots, kcal, protein, fat, carb, fiber, salt, veg, ...more };
};

const B: EatSlot = 'breakfast';
const L: EatSlot = 'lunch';
const S: EatSlot = 'snack';
const D: EatSlot = 'dinner';

/** 並びは、画面に出す順。 */
export const QUICK_FOODS: readonly QuickFood[] = [
  // 給食は、1日に必要な量の3分の1（学校給食摂取基準の考え方）。中身は定食と同じとみる。
  food('set_meal', '給食', [L], { id: 'school', ages: [6, 15], share: 1 / 3 }),
  food('rice_set', 'ごはん', [B]),
  food('toast', 'パン', [B, L]),
  food('bento', '弁当', [L, D]),
  food('set_meal', '定食', [L, D]),
  food('onigiri', 'おにぎり', [B, L, S, D]),
  food('sandwich', 'サンド', [B, L]),
  food('ramen', 'ラーメン', [L, D]),
  food('udon', 'うどん', [L, D]),
  food('pasta', 'パスタ', [L, D]),
  food('donburi', '丼', [L, D]),
  food('curry', 'カレー', [L, D]),
  food('burger', 'バーガー', [L, D]),
  food('salad', 'サラダ', [B, L, D]),
  food('cereal', 'シリアル', [B]),
  food('yogurt', 'ヨーグルト', [B, S]),
  food('banana', 'バナナ', [B, S]),
  food('fruit', 'くだもの', [B, S]),
  food('milk', '牛乳', [B, S]),
  food('latte', 'ラテ', [B, S]),
  food('chocolate', 'チョコ', [S]),
  food('cookie', 'クッキー', [S]),
  food('cake', 'ケーキ', [S]),
  food('icecream', 'アイス', [S]),
  food('nuts', 'ナッツ', [S]),
  food('beer', 'ビール', [S, D], { ages: [20, 120] }),
];
