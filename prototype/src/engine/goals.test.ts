import { describe, expect, it } from 'vitest';
import type { Body, Dish, Goal, Member } from './types';
import { DEMO_ONBOARDING, defaultCatalog as catalog } from '../data';
import { createInitialState } from './state';
import { goalFit, goalTilt } from './goals';
import { dishNutrients } from './nutrition';

const dish = (id: string) => catalog.dishById.get(id) as Dish;
const body = (goal: Goal): Body => ({ sex: 'female', age: 38, ageOn: '2026-11-09', heightCm: 158, weightKg: 58, activity: 'normal', goal });
const member = (goal?: Goal, i = 0): Member => ({ id: `m${i}`, nickname: `${i}`, ageBand: 'adult', exclusions: [], ...(goal ? { body: body(goal) } : {}) });

describe('目的に合う料理', () => {
  it('ダイエットは軽い料理、筋トレはたんぱく質の多い料理、健康は塩分の少ない・野菜の多い料理', () => {
    expect(goalFit(catalog, dish('salmon_shioyaki'), 'slim')).toBeGreaterThan(0.8);
    expect(goalFit(catalog, dish('samgyeopsal'), 'slim')).toBeLessThan(-1);
    expect(goalFit(catalog, dish('sukiyaki'), 'build')).toBeGreaterThan(1);
    expect(goalFit(catalog, dish('tomato_egg'), 'health')).toBeGreaterThan(goalFit(catalog, dish('thit_kho_trung'), 'health') + 1);
    expect(goalFit(catalog, dish('salmon_shioyaki'), 'keep')).toBe(0);
  });
  it('点の差は小さい（定番の3点より小さく、1人だけなら半分くらい）', () => {
    for (const d of catalog.dishes) for (const goal of ['slim', 'build', 'health'] as const) {
      expect(Math.abs(goalTilt(catalog, d, [member(goal)]).score)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(goalTilt(catalog, d, [member(goal), member(undefined, 1), member(undefined, 2), member(undefined, 3)]).score)).toBeLessThanOrEqual(0.75);
    }
  });
  it('目的のある人がいなければ、何も変えない', () => {
    expect(goalTilt(catalog, dish('karaage'), [member(), member('keep', 1)])).toEqual({ score: 0 });
  });

  it('家族の1人が目的を決めると、1年の献立の平均が、その向きに少し動く。アレルギーなどの決まりは同じ', () => {
    const mean = (goal?: Goal) => {
      const sum = { kcal: 0, protein: 0, salt: 0, n: 0 };
      for (let m = 1; m <= 12; m++) for (const d of ['05', '19']) {
        const input = { ...DEMO_ONBOARDING, members: DEMO_ONBOARDING.members.map((x, i) => (i < 2 && goal ? { ...x, body: body(goal) } : x)) };
        const s = createInitialState(input, catalog, `2026-${String(m).padStart(2, '0')}-${d}`);
        for (const meal of s.meals) for (const id of meal.dishIds) {
          const n = dishNutrients(s.household, catalog, dish(id));
          sum.kcal += n.kcal; sum.protein += n.protein; sum.salt += n.salt;
        }
        sum.n += s.meals.length;
      }
      return { kcal: sum.kcal / sum.n, protein: sum.protein / sum.n, salt: sum.salt / sum.n };
    };
    const base = mean();
    expect(mean('slim').kcal).toBeLessThan(base.kcal * 0.99);
    expect(mean('build').protein).toBeGreaterThan(base.protein * 1.01);
    expect(mean('health').salt).toBeLessThan(base.salt * 0.99);
  });
});
