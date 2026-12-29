import { describe, expect, it } from 'vitest';
import type { AppState, Body, Member, OnboardingInput, PlannedMeal } from './types';
import { DEMO_ONBOARDING, defaultCatalog as catalog } from '../data';
import { advanceDay, createInitialState } from './state';
import { recipesOfMeal } from './recipe';
import { goOf, personDay, platingOn, quickFoodsFor, recordEaten, recordWeight, usualRice } from './intake';
import { dinnerKcal, firstBody, needOf, portionOf, targetOf } from './body';
import { servingsFor } from './context';
import { extrasOn } from './extras';

const MON = '2026-11-09';
const body = (over: Partial<Body> = {}): Body => ({
  sex: 'female', age: 38, ageOn: MON, heightCm: 158, weightKg: 58, activity: 'normal', goal: 'keep', ...over,
});
/** デモの家族（ママ・パパ・小学生・幼児）。ママに体の情報を付け、その日の献立を決めておく。 */
function family(mama: Body | null, dishIds: string[] = ['karaage', 'miso_tofu_wakame'], extras?: OnboardingInput['extras']): AppState {
  const s = createInitialState({ ...DEMO_ONBOARDING, ...(extras ? { extras } : {}) }, catalog, MON);
  if (mama) s.household.members[0].body = mama;
  const meal = s.meals.find((m) => m.date === MON) as PlannedMeal;
  meal.dishIds = dishIds;
  meal.absentMemberIds = [];
  meal.servings = servingsFor(s.household);
  return s;
}
const mealOf = (s: AppState): PlannedMeal => s.meals.find((m) => m.date === MON) as PlannedMeal;
const plateOf = (s: AppState, i = 0) => platingOn(s, catalog, mealOf(s))?.plates[i];
const me = (s: AppState) => s.household.members[0] as Member & { body: Body };
const day = (s: AppState, hour = 21, date = MON) => personDay(s, catalog, me(s), date, hour);

describe('盛りつけ', () => {
  it('体の情報がない人は、年齢の区分のとおり。ごはんは中くらいの茶わん', () => {
    const p = platingOn(family(null), catalog, mealOf(family(null)));
    expect(p?.plates.map((x) => x.portion)).toEqual([1, 1, 0.7, 0.5]);
    expect(p?.plates.map((x) => x.rice)).toEqual([150, 150, 110, 80]);
    expect(p?.plates.every((x) => !x.personal)).toBe(true);
    expect(p?.plates.reduce((a, x) => a + x.share, 0)).toBeCloseTo(1);
  });

  it('体に合わせると、夕食がめやすの量になるように、ごはんが決まる', () => {
    const s = family(body());
    const plate = plateOf(s);
    expect(plate?.portion).toBe(0.9);
    expect(plate?.rice).toBeGreaterThan(100);
    expect(Math.abs((plate?.nutrients.kcal ?? 0) - dinnerKcal(body()))).toBeLessThan(12);
  });

  it('おかずが重い日は、ごはんが少ない。軽い日は多いが、ふつうの量の1.4倍まで', () => {
    const heavy = plateOf(family(body(), ['tonkatsu', 'potato_salad']))?.rice ?? 0;
    const light = plateOf(family(body(), ['salmon_shioyaki', 'spinach_ohitashi']))?.rice ?? 0;
    const usual = usualRice(body());
    expect(usual).toBe(160);
    expect(heavy).toBe(80); // 半分より少なくしない
    expect(light).toBeGreaterThan(usual);
    expect(light).toBeLessThanOrEqual(usual * 1.4 + 5);
  });

  it('つまみで変えた割合は、毎日のごはんにかかる', () => {
    const base = plateOf(family(body()))?.rice ?? 0;
    expect(plateOf(family(body({ rice: 0.5 })))?.rice).toBeCloseTo(base / 2, -1);
  });

  it('めん・パン・まぜごはんの日は、ごはんを付けない。カレー・丼は、ごはんの量を1人ずつ決める', () => {
    expect(plateOf(family(body(), ['carbonara']))?.rice).toBeNull();
    expect(plateOf(family(body(), ['omurice']))?.rice).toBeNull();
    expect(platingOn(family(body(), ['carbonara']), catalog, mealOf(family(body(), ['carbonara'])))).toMatchObject({ rice: 0, go: 0, riceDishId: null });
    const curry = family(body({ goal: 'slim' }), ['curry_rice']);
    const p = platingOn(curry, catalog, mealOf(curry));
    expect(p?.riceDishId).toBe('curry_rice');
    expect(p?.plates[0].rice).toBeLessThan(150);
    expect(p?.plates[1].rice).toBe(210); // 米100g ＝ 炊いて約213g
  });

  it('カレーの日は、作り方の米の量も、盛りつけの合計に合う', () => {
    const rice = (s: AppState) => recipesOfMeal(s, catalog, mealOf(s))[0].ingredients.find((x) => x.ingredientId === 'rice')?.amount;
    expect(rice(family(null, ['curry_rice']))).toBe('2と1/2合'); // 3.2人分（米 320g）
    const text = (go: number) => (go % 1 === 0 ? `${go}合` : `${go > 1 ? `${Math.floor(go)}と` : ''}1/2合`);
    for (const over of [{ goal: 'slim' as const }, { rice: 0.5 }, { rice: 1.5, activity: 'high' as const }]) {
      const s = family(body(over), ['curry_rice']);
      expect(rice(s)).toBe(text(platingOn(s, catalog, mealOf(s))?.go ?? 0));
    }
    // ごはんを半分にすると、炊く量も減る。
    expect(rice(family(body({ rice: 0.5 }), ['curry_rice']))).toBe('2合');
  });

  it('昼が多かった日は、ダイエットの人だけ、ごはんを減らす', () => {
    const big = { foods: ['ramen', 'onigiri', 'cake'], size: 'l' as const };
    const slim = body({ goal: 'slim' });
    const less = plateOf(family(recordEaten(slim, 'lunch', MON, big, false)))?.rice ?? 0;
    expect(less).toBeLessThan(plateOf(family(slim))?.rice ?? 0);
    expect(less).toBeGreaterThanOrEqual(usualRice(slim) / 2 - 5);
    expect(plateOf(family(recordEaten(body(), 'lunch', MON, big, false)))?.rice).toBe(plateOf(family(body()))?.rice);
  });

  it('外で食べる人の皿はない。みんな外で食べる日は null', () => {
    const s = family(body());
    mealOf(s).absentMemberIds = [s.household.members[1].id];
    expect(platingOn(s, catalog, mealOf(s))?.plates).toHaveLength(3);
    mealOf(s).absentMemberIds = s.household.members.map((m) => m.id);
    expect(platingOn(s, catalog, mealOf(s))).toBeNull();
  });

  it('米は 0.5 合きざみで切り上げる（1割までの不足は気にしない）', () => {
    expect([0, 100, 320, 330, 380, 640, 700].map(goOf)).toEqual([0, 0.5, 1, 1, 1.5, 2, 2.5]);
  });
});

describe('1日に食べた量', () => {
  it('夕食は、献立から自動で入る。ほかの食事は、決めるまで数えない', () => {
    const d = day(family(body()));
    expect(d.slots.map((x) => x.kind)).toEqual(['unset', 'unset', 'unset', 'plan']);
    expect(d.eaten.kcal).toBeCloseTo(d.plate?.nutrients.kcal ?? 0);
    expect(d.target).toBe(targetOf(body()));
  });

  it('時間になるまでは「このあと」に入る。きょう選んだ物は、すぐ食べた分に入る', () => {
    const b = recordEaten(recordEaten(body(), 'breakfast', MON, { foods: ['toast'] }, true), 'lunch', MON, { foods: ['ramen'] }, true);
    const morning = day(family(b), 10);
    expect(morning.slots.map((x) => x.done)).toEqual([true, false, false, false]);
    expect(morning.eaten.kcal).toBeCloseTo(238.9, 0);
    expect(morning.ahead.kcal).toBeGreaterThan(900);
    const early = day(family(recordEaten(b, 'lunch', MON, { foods: ['burger'] }, false)), 10);
    expect(early.slots[1]).toMatchObject({ kind: 'pick', foods: ['burger'], done: true, own: true });
  });

  it('「いつもの」は毎日続く。ちがう日だけ、その日の記録になる', () => {
    let b = recordEaten(body(), 'lunch', MON, { foods: ['bento'] }, true);
    b = recordEaten(b, 'lunch', '2026-11-10', { foods: ['ramen', 'salad'], size: 'l' }, false);
    const s = family(b);
    expect(day(s).slots[1].foods).toEqual(['bento']);
    const tue = day(s, 21, '2026-11-10');
    expect(tue.slots[1]).toMatchObject({ foods: ['ramen', 'salad'], size: 'l', own: true });
    expect(tue.slots[1].nutrients.kcal).toBeCloseTo((457.2 + 98.1) * 1.5, 0);
    expect(day(s, 21, '2026-11-11').slots[1].foods).toEqual(['bento']);
    // その日の記録を「いつもの」にすると、その日の記録は消える。
    expect(recordEaten(b, 'lunch', '2026-11-10', { foods: ['udon'] }, true).log).toBeUndefined();
  });

  it('食べる時間の外の朝は off。朝ごはんの量（家族の分）からも外す', () => {
    const three = { meals: 'three' as const };
    const s = family(body({ window: { start: 12, hours: 8 } }), undefined, three);
    expect(day(s).slots[0]).toMatchObject({ kind: 'off', foods: [] });
    const full = family(body(), undefined, three);
    expect(day(full).slots[0]).toMatchObject({ kind: 'plan' });
    const breakfast = (x: AppState) => extrasOn(x.household, catalog, MON).find((e) => e.slot === 'breakfast')?.servings;
    expect((breakfast(full) ?? 0) - (breakfast(s) ?? 0)).toBeCloseTo(0.9);
  });

  it('外で食べる日・作らなかった日は、夕食を数えない。選べば入る', () => {
    const s = family(body());
    mealOf(s).status = 'skipped';
    expect(day(s).slots[3].kind).toBe('unset');
    s.household.members[0].body = recordEaten(body(), 'dinner', MON, { foods: ['curry'] }, false);
    expect(day(s).slots[3]).toMatchObject({ kind: 'pick', foods: ['curry'] });
    const out = family(body());
    mealOf(out).absentMemberIds = [out.household.members[0].id];
    expect(day(out)).toMatchObject({ plate: null });
  });

  it('子どもは、体の大きさに合わせて数える。給食は1日の3分の1', () => {
    const s = family(null);
    const kid = s.household.members[2];
    kid.body = recordEaten(firstBody('child', 'female', MON) as Body, 'lunch', MON, { foods: ['school'] }, true);
    const d = personDay(s, catalog, kid as Member & { body: Body }, MON, 21);
    expect(d.slots[1].nutrients.kcal).toBeCloseTo(targetOf(kid.body) / 3, 0);
    kid.body = recordEaten(kid.body, 'lunch', MON, { foods: ['curry'] }, false);
    expect(personDay(s, catalog, kid as Member & { body: Body }, MON, 21).slots[1].nutrients.kcal).toBeCloseTo(628 * portionOf(kid), 0);
  });

  it('お酒は大人だけ。給食は小中学生だけ', () => {
    const ids = (b: Body, slot: 'lunch' | 'snack') => quickFoodsFor(catalog, b, slot).map((f) => f.id);
    expect(ids(body(), 'snack')).toContain('beer');
    expect(ids(body({ age: 19 }), 'snack')).not.toContain('beer');
    expect(ids(body({ age: 10 }), 'lunch')[0]).toBe('school');
    expect(ids(body(), 'lunch')).not.toContain('school');
  });
});

describe('体重の記録', () => {
  it('新しい体重で、必要な量を計算し直す。同じ日は書きかえる', () => {
    let b = recordWeight(body(), '2026-11-16', 57.4);
    expect(b.weights).toEqual([{ date: MON, kg: 58 }, { date: '2026-11-16', kg: 57.4 }]);
    expect(needOf(b)).toBeLessThan(needOf(body()));
    b = recordWeight(b, '2026-11-16', 57.2);
    expect(b.weights).toHaveLength(2);
    // 前の日を直しても、いちばん新しい体重のまま。
    expect(recordWeight(b, '2026-11-12', 60)).toMatchObject({ weightKg: 57.2 });
  });
  it('日が進んでも残る', () => {
    const s = family(recordWeight(body(), MON, 57.5));
    expect(advanceDay(s, catalog).state.household.members[0].body).toMatchObject({ weightKg: 57.5 });
  });
});
