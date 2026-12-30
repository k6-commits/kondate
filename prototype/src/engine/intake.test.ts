import { describe, expect, it } from 'vitest';
import type { AppState, Body, Member, OnboardingInput, PlannedMeal } from './types';
import { DEMO_ONBOARDING, defaultCatalog as catalog } from '../data';
import { advanceDay, createInitialState } from './state';
import { recipesOfMeal } from './recipe';
import { canBeUsual, goOf, personDay, platingOn, quickFoodsFor, recordEaten, recordWeight, usualRice } from './intake';
import { dinnerKcal, firstBody, needOf, noteBody, portionOf, targetOf } from './body';
import { servingsFor } from './context';
import { extrasOn, slotAmount } from './extras';
import { dishNutrients } from './nutrition';
import { followDinner } from './replan';
import { handleUserText } from './conversation';

const MON = '2026-11-09';
const TUE = '2026-11-10';
const THU = '2026-11-12';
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
    const less = plateOf(family(recordEaten(slim, 'lunch', MON, big, false, MON)))?.rice ?? 0;
    expect(less).toBeLessThan(plateOf(family(slim))?.rice ?? 0);
    expect(less).toBeGreaterThanOrEqual(usualRice(slim) / 2 - 5);
    expect(plateOf(family(recordEaten(body(), 'lunch', MON, big, false, MON)))?.rice).toBe(plateOf(family(body()))?.rice);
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
    const b = recordEaten(recordEaten(body(), 'breakfast', MON, { foods: ['toast'] }, true, MON), 'lunch', MON, { foods: ['ramen'] }, true, MON);
    const morning = day(family(b), 10);
    expect(morning.slots.map((x) => x.done)).toEqual([true, false, false, false]);
    expect(morning.eaten.kcal).toBeCloseTo(238.9, 0);
    expect(morning.ahead.kcal).toBeGreaterThan(900);
    const early = day(family(recordEaten(b, 'lunch', MON, { foods: ['burger'] }, false, MON)), 10);
    expect(early.slots[1]).toMatchObject({ kind: 'pick', foods: ['burger'], done: true, own: true });
  });

  it('「いつもの」は毎日続く。ちがう日だけ、その日の記録になる', () => {
    let b = recordEaten(body(), 'lunch', MON, { foods: ['bento'] }, true, MON);
    b = recordEaten(b, 'lunch', TUE, { foods: ['ramen', 'salad'], size: 'l' }, false, TUE);
    const s = family(b);
    expect(day(s).slots[1].foods).toEqual(['bento']);
    const tue = day(s, 21, TUE);
    expect(tue.slots[1]).toMatchObject({ foods: ['ramen', 'salad'], size: 'l', own: true });
    expect(tue.slots[1].nutrients.kcal).toBeCloseTo((457.2 + 98.1) * 1.5, 0);
    expect(day(s, 21, '2026-11-11').slots[1].foods).toEqual(['bento']);
    // その日の記録を「いつもの」にすると、その日の記録は消える（前の日は、前の「いつもの」が残る）。
    const next = recordEaten(b, 'lunch', TUE, { foods: ['udon'] }, true, TUE);
    expect(next.usual?.lunch).toEqual({ foods: ['udon'], from: TUE });
    expect(next.log).toEqual({ [MON]: { lunch: { foods: ['bento'] } } });
  });

  it('「いつもの」を変えても、過ぎた日は変わらない。変えた日から先だけが変わる', () => {
    const b = recordEaten(body(), 'lunch', MON, { foods: ['bento'] }, true, MON);
    const s = { ...family(b), today: THU };
    const before = day(s, 21, MON).slots[1];
    expect(before.nutrients.kcal).toBeCloseTo(504, 0);
    s.household.members[0].body = recordEaten(b, 'lunch', THU, { foods: ['ramen'], size: 'l' }, true, THU);
    expect(day(s, 21, MON).slots[1]).toMatchObject({ foods: ['bento'], nutrients: before.nutrients });
    expect(day(s, 21, '2026-11-11').slots[1].foods).toEqual(['bento']);
    expect(day(s, 21, THU).slots[1]).toMatchObject({ foods: ['ramen'], size: 'l', own: false });
    expect(day(s, 21, '2026-11-13').slots[1].foods).toEqual(['ramen']);
    // はじめて「いつもの」を決めた日より前は、決めていないまま
    s.household.members[0].body = recordEaten(body(), 'lunch', THU, { foods: ['ramen'] }, true, THU);
    expect(day(s, 21, MON).slots[1].kind).toBe('unset');
    expect(s.household.members[0].body.log).toBeUndefined();
  });

  it('過ぎた日を見ながら「いつもの」にしたら、その日の記録と、今日からの「いつもの」になる。ほかの日の記録は残る', () => {
    const b = recordEaten(body(), 'lunch', THU, { foods: ['curry'] }, false, THU);
    const next = recordEaten(b, 'lunch', TUE, { foods: ['bento'] }, true, THU);
    expect(next.usual).toEqual({ lunch: { foods: ['bento'], from: THU } });
    expect(next.log).toEqual({ [THU]: { lunch: { foods: ['curry'] } }, [TUE]: { lunch: { foods: ['bento'] } } });
    // 同じ物を選び直しても、決めた日は動かない
    const again = recordEaten(next, 'lunch', '2026-11-13', { foods: ['bento'] }, true, '2026-11-13');
    expect(again.usual).toEqual(next.usual);
    expect(again.log).toEqual(next.log);
  });

  it('体の情報を入れる前の日と、5週間より前の日には、書かない', () => {
    const b = recordEaten(body({ ageOn: '2026-11-11' }), 'lunch', '2026-11-11', { foods: ['bento'] }, true, '2026-11-11');
    expect(Object.keys(recordEaten(b, 'lunch', THU, { foods: ['udon'] }, true, THU).log ?? {})).toEqual(['2026-11-11']);
    const long = recordEaten({ ...b, ageOn: '2026-01-05', usual: { lunch: { foods: ['bento'] } } }, 'lunch', THU, { foods: ['udon'] }, true, THU);
    expect(Object.keys(long.log ?? {}).sort()[0]).toBe('2026-10-08');
    expect(Object.keys(long.log ?? {})).toHaveLength(35);
  });

  it('食べる時間を変えて朝を食べなくなっても、過ぎた日の朝は変わらない（前の朝・献立の朝・食べない朝）', () => {
    const three = { meals: 'three' as const };
    const window = { start: 12, hours: 8 as const };
    const toast = recordEaten(body(), 'breakfast', MON, { foods: ['toast'] }, true, MON);
    const s = { ...family(toast, undefined, three), today: THU };
    const set = (prev: Body, next: Body) => {
      s.household.members[0].body = noteBody(prev, next, THU);
    };
    set(toast, { ...toast, window });
    expect(day(s, 21, TUE).slots[0]).toMatchObject({ kind: 'pick', foods: ['toast'] });
    expect(day(s, 21, THU).slots[0].kind).toBe('off');
    // 朝ごはんの献立を食べていた人
    set(body(), body({ window }));
    expect(day(s, 21, TUE).slots[0].kind).toBe('plan');
    expect(day(s, 21, THU).slots[0].kind).toBe('off');
    // 朝を食べるようにしたとき
    set(body({ window }), body());
    expect(day(s, 21, TUE).slots[0].kind).toBe('none');
    expect(day(s, 21, THU).slots[0].kind).toBe('plan');
    // 朝が入る時間どうしなら、何も書かない
    expect(noteBody(body(), body({ window: { start: 7, hours: 12 } }), THU).log).toBeUndefined();
  });

  it('家族みんなが朝を食べなくなっても、過ぎた日の朝の献立と、その日の量は変わらない', () => {
    const three = { meals: 'three' as const, lunchStyle: 'home' as const, lunchCount: 1 };
    const alone = (b: Body): AppState => {
      const s = { ...family(b, undefined, three), today: THU };
      return { ...s, household: { ...s.household, members: [{ ...s.household.members[0], body: b }] } };
    };
    const kcal = (s: AppState, date: string) => day(s, 21, date).slots.map((x) => [x.kind, Math.round(x.nutrients.kcal)]);
    const breakfast = (s: AppState, date: string) => extrasOn(s.household, catalog, date).some((x) => x.slot === 'breakfast');
    const was = alone(body());
    expect(day(was, 21, MON).slots.map((x) => x.kind)).toEqual(['plan', 'plan', 'unset', 'plan']);
    const window = { start: 12, hours: 8 as const };
    const { window: _, ...open } = noteBody(body(), body({ window }), THU);
    const none = recordEaten(body(), 'breakfast', THU, { foods: [] }, true, THU);
    // 食べる時間を変えたとき・「いつも」の朝を「食べない」にしたとき（2つ目は、その日のうちに戻した体）
    const cases: [Body, Body][] = [
      [body({ window }), open],
      [none, recordEaten(none, 'breakfast', THU, { foods: ['plan'] }, true, THU)],
    ];
    for (const [next, again] of cases) {
      const changed = noteBody(body(), next, THU);
      const now = alone(changed);
      expect(kcal(now, MON)).toEqual(kcal(was, MON));
      expect([breakfast(now, MON), breakfast(now, THU)]).toEqual([true, false]);
      // 今日からは、朝の分をほかの食事に分ける
      expect(day(now, 21, THU).slots[1].nutrients.kcal).toBeGreaterThan(day(was, 21, THU).slots[1].nutrients.kcal * 1.2);
      // その日のうちに戻したら、元のまま
      const back = noteBody(changed, again, THU);
      expect(back.breakfastTurns).toBeUndefined();
      expect([kcal(alone(back), MON), kcal(alone(back), THU)]).toEqual([kcal(was, MON), kcal(was, THU)]);
    }
    // 朝を食べるようにしたとき
    const off = alone(body({ window }));
    const on = alone(noteBody(body({ window }), body(), THU));
    expect(kcal(on, MON).slice(1)).toEqual(kcal(off, MON).slice(1));
    expect([breakfast(on, MON), breakfast(on, THU)]).toEqual([false, true]);
    // 火曜にはじめて、木曜にやめた：月曜と木曜は朝を食べる大きさ、火曜は朝を食べない大きさ
    const tried = noteBody(body(), body({ window }), TUE);
    const { window: __, ...stopped } = tried;
    const both = noteBody(tried, stopped, THU);
    expect([MON, TUE, THU].map((d) => portionOf({ ageBand: 'adult', body: both }, d))).toEqual([0.9, 1.2, 0.9]);
  });

  it('食べる時間に朝が入らない人が朝を食べた日は、「いつも」にせず、その日の記録にする', () => {
    const b = body({ window: { start: 12, hours: 8 } });
    expect(canBeUsual(b, 'breakfast')).toBe(false);
    expect([canBeUsual(body(), 'breakfast'), canBeUsual(b, 'lunch'), canBeUsual(b, 'dinner')]).toEqual([true, true, false]);
    const next = recordEaten(b, 'breakfast', MON, { foods: ['toast'] }, true, MON);
    expect(next.usual).toBeUndefined();
    expect(next.log).toEqual({ [MON]: { breakfast: { foods: ['toast'] } } });
    expect(day(family(next)).slots[0]).toMatchObject({ kind: 'pick', foods: ['toast'] });
    expect(day(family(next)).slots[0].nutrients.kcal).toBeCloseTo(238.9, 0);
    expect(day(family(next), 21, TUE).slots[0].kind).toBe('off');
  });

  it('献立の夕食も、少なめ・多めで変わる（朝・昼の献立と同じ）', () => {
    const at = (size?: 's' | 'l') => day(family(recordEaten(body(), 'dinner', MON, { foods: ['plan'], ...(size ? { size } : {}) }, false, MON))).slots[3].nutrients.kcal;
    expect(at()).toBeGreaterThan(500);
    expect(at('l')).toBeCloseTo(at() * 1.5, 1);
    expect(at('s')).toBeCloseTo(at() * 0.7, 1);
    const both = day(family(recordEaten(body(), 'dinner', MON, { foods: ['plan', 'beer'], size: 'l' }, false, MON))).slots[3];
    expect(both.nutrients.kcal).toBeCloseTo((at() + (catalog.quick.get('beer')?.kcal ?? 0)) * 1.5, 0);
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
    s.household.members[0].body = recordEaten(body(), 'dinner', MON, { foods: ['curry'] }, false, MON);
    expect(day(s).slots[3]).toMatchObject({ kind: 'pick', foods: ['curry'] });
    const out = family(body());
    mealOf(out).absentMemberIds = [out.household.members[0].id];
    expect(day(out)).toMatchObject({ plate: null });
    expect(day(out).slots[3].kind).toBe('unset');
    // いない日になっていても、「献立を食べた」と記録すれば数える
    const plan = (b: Body): Body => recordEaten(b, 'dinner', MON, { foods: ['plan'] }, false, MON);
    out.household.members[0].body = plan(body());
    expect(day(out).slots[3].kind).toBe('plan');
    expect(day(out).eaten.kcal).toBeCloseTo(day(family(body())).eaten.kcal);
    // 献立を食べなかった日は、盛りつけもない
    expect(day(family(recordEaten(body(), 'dinner', MON, { foods: [] }, false, MON))).plate).toBeNull();
  });

  it('お弁当・お昼の献立も、その人の大きさで数える。朝を食べない人は、昼も多くなる', () => {
    const three = { meals: 'three' as const, lunchStyle: 'home' as const, lunchCount: 4 };
    const lunchOf = (b: Body) => {
      const s = family(b, undefined, three);
      const x = extrasOn(s.household, catalog, MON).find((e) => e.slot === 'lunch');
      return { slot: day(s).slots[1], adult: x ? dishNutrients(s.household, catalog, x.dish).kcal : 0 };
    };
    const plain = lunchOf(body());
    expect(plain.slot.kind).toBe('plan');
    expect(plain.slot.nutrients.kcal).toBeCloseTo(plain.adult * 0.9, 0);
    const window = lunchOf(body({ window: { start: 12, hours: 8 } }));
    expect(window.slot.nutrients.kcal).toBeCloseTo(window.adult * 1.2, 0);
    const big = lunchOf(body({ sex: 'male', heightCm: 180, weightKg: 80, activity: 'high' }));
    expect(big.slot.nutrients.kcal).toBeGreaterThan(big.adult * 1.3);
  });

  it('子どもは、体の大きさに合わせて数える。給食は1日の3分の1', () => {
    const s = family(null);
    const kid = s.household.members[2];
    kid.body = recordEaten(firstBody('child', 'female', MON) as Body, 'lunch', MON, { foods: ['school'] }, true, MON);
    const d = personDay(s, catalog, kid as Member & { body: Body }, MON, 21);
    expect(d.slots[1].nutrients.kcal).toBeCloseTo(targetOf(kid.body) / 3, 0);
    kid.body = recordEaten(kid.body, 'lunch', MON, { foods: ['curry'] }, false, MON);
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

describe('お弁当・お昼を作る量', () => {
  const bento = (count: number, set: (s: AppState) => void) => {
    const s = family(null, undefined, { meals: 'dinner_bento', lunchCount: count });
    set(s);
    return slotAmount(s.household, 'bento', MON);
  };
  const put = (i: number, b: Body) => (s: AppState) => {
    s.household.members[i].body = b;
  };
  const planLunch = body({ goal: 'slim', usual: { lunch: { foods: ['plan'] } } }); // 大きさ 0.8

  it('体の情報がない家族は、人数のまま', () => {
    expect(bento(2, () => {})).toEqual({ people: 2, servings: 2 });
    expect(bento(4, () => {})).toEqual({ people: 4, servings: 4 });
  });
  it('食べると分かる人だけ、その人の大きさにする', () => {
    // 2人分では、だれが食べるか分からないので、そのまま。「いつも献立」の人は、その人の大きさ
    expect(bento(2, put(0, body({ goal: 'slim' })))).toEqual({ people: 2, servings: 2 });
    expect(bento(2, put(0, planLunch))).toEqual({ people: 2, servings: 1.8 });
    // 家族みんなの分があるなら、みんなが食べる。ほかの物を食べる人は、1人分のまま
    expect(bento(4, put(0, body({ goal: 'slim' })))).toEqual({ people: 4, servings: 3.8 });
    expect(bento(4, put(0, body({ goal: 'slim', usual: { lunch: { foods: ['ramen'] } } })))).toEqual({ people: 4, servings: 4 });
    // 人数より多い人が「いつも献立」でも、人数を超えない
    expect(
      bento(1, (s) => {
        put(0, planLunch)(s);
        put(1, planLunch)(s);
      }),
    ).toEqual({ people: 1, servings: 0.8 });
  });
  it('買い物の量も、同じ大きさになる', () => {
    const s = family(planLunch, undefined, { meals: 'dinner_bento', lunchCount: 1 });
    const x = extrasOn(s.household, catalog, MON).find((e) => e.slot === 'bento');
    expect(x).toMatchObject({ people: 1, servings: 0.8 });
  });
});

describe('今夜の献立を食べない人', () => {
  const say = (s: AppState, foods: string[], i = 0): AppState => {
    const members = s.household.members.map((m, k) => (k === i ? { ...m, body: recordEaten(m.body ?? body(), 'dinner', s.today, { foods }, false, s.today) } : m));
    return { ...s, household: { ...s.household, members } };
  };
  const ids = (s: AppState) => mealOf(s).absentMemberIds;
  const mama = (s: AppState) => s.household.members[0].id;

  it('「食べない」と記録したら、その人の分を、作る量・盛りつけ・買い物から外す。トークには書かない', () => {
    const s = say(family(body()), []);
    const go = platingOn(s, catalog, mealOf(s))?.go ?? 0;
    const r = followDinner(s, catalog, mama(s), 10);
    expect(r.change).toBe('out');
    expect(ids(r.state)).toEqual([mama(s)]);
    expect(mealOf(r.state).servings).toBeCloseTo(mealOf(s).servings - 0.9);
    expect(platingOn(r.state, catalog, mealOf(r.state))?.plates.map((p) => p.member.nickname)).toEqual(['パパ', 'はると', 'ゆい']);
    expect(platingOn(r.state, catalog, mealOf(r.state))?.go).toBeLessThanOrEqual(go);
    expect(r.state.chat).toBe(s.chat);
    // 記録は残る。本人の画面でも「食べない」のまま
    expect(day(r.state, 10).slots[3].kind).toBe('none');
    expect(followDinner(r.state, catalog, mama(s), 10).change).toBeNull();
  });
  it('外で食べた物だけを選んだときも同じ。献立といっしょに選んだときと、サラダだけ足したときは、外さない', () => {
    const s = family(body());
    expect(followDinner(say(s, ['ramen']), catalog, mama(s), 12).change).toBe('out');
    expect(followDinner(say(s, ['plan', 'ramen']), catalog, mama(s), 12).change).toBeNull();
    expect(followDinner(say(s, ['plan', 'salad']), catalog, mama(s), 12).change).toBeNull();
  });
  it('やっぱり献立を食べる、と記録し直したら、もとの量に戻す', () => {
    const s = family(body());
    const out = followDinner(say(s, []), catalog, mama(s), 10).state;
    const back = followDinner(say(out, ['plan']), catalog, mama(s), 10);
    expect(back.change).toBe('back');
    expect(ids(back.state)).toEqual([]);
    // 記録のない、ふだんの日に戻る（まだ食べていない夕食を、食べた分に数えない）
    expect(me(back.state).body.log).toBeUndefined();
    expect(day(back.state, 10).slots[3]).toMatchObject({ kind: 'plan', done: false });
    const more = followDinner(say(out, ['plan', 'ramen']), catalog, mama(s), 10);
    expect(more.change).toBe('back');
    expect(me(more.state).body.log?.[MON]?.dinner?.foods).toEqual(['plan', 'ramen']);
    expect(mealOf(back.state).servings).toBe(mealOf(s).servings);
    expect(mealOf(back.state).dishIds).toEqual(mealOf(s).dishIds);
    expect(back.state.chat).toBe(out.chat);
  });
  it('夕食が終わる時刻のあと・もう作った日・過ぎた日・献立のない日は、記録だけ', () => {
    const s = say(family(body()), []);
    expect(followDinner(s, catalog, mama(s), 20).change).toBeNull();
    expect(followDinner(s, catalog, mama(s), 19.9).change).toBe('out');
    for (const status of ['cooked', 'skipped'] as const) {
      const done = { ...s, meals: s.meals.map((m) => (m.date === MON ? { ...m, status } : m)) };
      expect(followDinner(done, catalog, mama(s), 10).change).toBeNull();
    }
    expect(followDinner({ ...s, meals: [] }, catalog, mama(s), 10).change).toBeNull();
    expect(followDinner(advanceDay(s, catalog).state, catalog, mama(s), 10).change).toBeNull();
    expect(followDinner(family(body()), catalog, mama(s), 10).change).toBeNull();
  });
  it('みんなが食べない日は、夕食なし。1人が戻れば、家で食べる日に戻る', () => {
    let s = family(body());
    for (let i = 0; i < 4; i++) s = followDinner(say(s, [], i), catalog, s.household.members[i].id, 10).state;
    expect(ids(s)).toHaveLength(4);
    expect(platingOn(s, catalog, mealOf(s))).toBeNull();
    const back = followDinner(say(s, ['plan'], 1), catalog, s.household.members[1].id, 10);
    expect(back.change).toBe('back');
    expect(platingOn(back.state, catalog, mealOf(back.state))?.plates.map((p) => p.member.nickname)).toEqual(['パパ']);
  });
  it('いない日だから入れていた料理が、戻った人の除外に当たるなら、替えて、そのわけをトークに残す', () => {
    const base = family(null, ['omurice']);
    const kid = base.household.members[2]; // はると：卵を除外
    mealOf(base).absentMemberIds = [kid.id];
    const s = say(base, ['plan'], 2);
    const r = followDinner(s, catalog, kid.id, 10);
    expect(r.change).toBe('back');
    expect(mealOf(r.state).dishIds).not.toContain('omurice');
    expect(r.state.chat.length).toBeGreaterThan(s.chat.length);
    expect(r.state.chat[r.state.chat.length - 1].text).toContain('除外（卵）に当たるので');
  });
  it('トークで「ママもいる」「ママはいらない」と言ったら、食い違う記録は消える（あとから言ったことを優先する）', () => {
    const s = family(body());
    const out = followDinner(say(s, []), catalog, mama(s), 10).state;
    const back = handleUserText(out, catalog, '今日はママもいる').state;
    expect(ids(back)).toEqual([]);
    expect(back.household.members[0].body?.log).toBeUndefined();
    expect(day(back, 10).slots[3].kind).toBe('plan');
    const plan = say(s, ['plan']);
    const gone = handleUserText(plan, catalog, '今日はママはいらない').state;
    expect(ids(gone)).toEqual([mama(s)]);
    expect(day(gone, 10).slots[3].kind).toBe('unset');
    // ほかの記録と、食い違わない記録は残る
    const ramen = say({ ...s, household: { ...s.household, members: s.household.members.map((m, i) => (i === 0 ? { ...m, body: recordEaten(body(), 'lunch', MON, { foods: ['udon'] }, false, MON) } : m)) } }, ['ramen']);
    const said = handleUserText(ramen, catalog, '今日はママはいらない').state;
    expect(said.household.members[0].body?.log).toEqual({ [MON]: { lunch: { foods: ['udon'] }, dinner: { foods: ['ramen'] } } });
    const again = handleUserText(said, catalog, '今日はママもいる').state;
    expect(again.household.members[0].body?.log).toEqual({ [MON]: { lunch: { foods: ['udon'] } } });
  });
});

describe('年齢が進んだ日', () => {
  const old = '2025-11-10'; // MON の次の日で、1年
  it('8時間の人が65歳になったら、食べる時間を直して、トークで知らせる', () => {
    const s = family(body({ age: 64, ageOn: old, window: { start: 12, hours: 8 } }));
    const next = advanceDay(s, catalog);
    expect(next.state.household.members[0].body).toMatchObject({ age: 65, window: { start: 10, hours: 12 } });
    const texts = next.replies.map((m) => m.text);
    expect(texts[0]).toBe('ママの年齢を1つ進めました。食べる時間は12時間にしました。');
    expect(texts[1]).toContain('は作りましたか？');
  });
  it('やせの線が上がって、ダイエットが終わったときも知らせる。料理はそのままで、これから作る量だけを直す', () => {
    const s = family(body({ age: 49, ageOn: old, heightCm: 160, weightKg: 51.5, goal: 'slim' }));
    const next = advanceDay(s, catalog);
    expect(next.state.household.members[0].body?.goal).toBe('keep');
    expect(next.replies[0].text).toBe('ママの年齢を1つ進めました。目的は「いまのまま」に戻しました。');
    const later = (x: AppState) => x.meals.filter((m) => m.date > MON);
    expect(later(next.state).map((m) => m.dishIds)).toEqual(later(s).map((m) => m.dishIds));
    for (const m of later(next.state)) expect(m.servings).toBe(servingsFor(next.state.household, m.absentMemberIds));
    expect(servingsFor(next.state.household)).toBeGreaterThan(servingsFor(s.household));
  });
  it('育つ人は、区分も進み、身長と体重を直すように頼む。何も変わらない大人のことは、書かない', () => {
    const s = family(body({ ageOn: old }));
    s.household.members[3].body = { ...(firstBody('preschool', 'female', old) as Body), age: 5 };
    const next = advanceDay(s, catalog);
    expect(next.state.household.members[3]).toMatchObject({ ageBand: 'child', role: 'child', body: { age: 6 } });
    expect(next.replies.map((m) => m.text).filter((t) => t.includes('年齢'))).toEqual(['ゆいの年齢を1つ進めました。身長と体重も、新しくしてください。']);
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
