import { describe, expect, it } from 'vitest';
import type { Activity, Body, Household, Member, Sex } from './types';
import {
  ageBody,
  bmrOf,
  dinnerKcal,
  eatHourChoices,
  firstBody,
  firstWindow,
  fitBody,
  fitWindow,
  goalChoices,
  isBody,
  needOf,
  needsCheck,
  portionOf,
  slimWeight,
  targetOf,
  usualSize,
  weightRange,
  windowSkipsBreakfast,
  zonesOf,
} from './body';
import { servingsFor } from './context';

const TODAY = '2026-12-29';
/** 仕様書の例の人（38歳・158cm・58kg）。 */
const mama = (over: Partial<Body> = {}): Body => ({
  sex: 'female', age: 38, ageOn: TODAY, heightCm: 158, weightKg: 58, activity: 'normal', goal: 'keep', ...over,
});
/** その家族（40歳・172cm・70kg）。 */
const papa = (over: Partial<Body> = {}): Body => ({ ...mama(), sex: 'male', age: 40, heightCm: 172, weightKg: 70, ...over });

describe('1日に必要な量', () => {
  it('38歳・158cm・58kg・ふつう：手で計算した値と合う', () => {
    // 国の基準値 21.9kcal × 53.3kg ＝ 1,167。体格の分は、式の比（1,192.5 ÷ 1,136.3 ＝ 1.049）。
    expect(bmrOf(mama())).toBeCloseTo(1225, 0);
    expect(needOf(mama())).toBeCloseTo(2143.7, 0);
    expect(targetOf(mama())).toBe(2150);
    expect(targetOf(mama({ goal: 'slim' }))).toBe(1900);
  });
  it('大きい人・動く人・若い人ほど、多い', () => {
    const base = needOf(mama());
    for (const more of [{ weightKg: 68 }, { heightCm: 168 }, { age: 31 }, { activity: 'high' as const }]) expect(needOf(mama(more))).toBeGreaterThan(base);
    expect(needOf(mama({ weightKg: 68 })) - base).toBeLessThan(260); // 10kg で、200kcal ほど
  });

  // 「日本人の食事摂取基準（2025年版）」参考表2：参照体位の人の、推定エネルギー必要量（低い・ふつう・高い）。
  const EER: [age: number, sex: Sex, kcal: [number | null, number, number | null]][] = [
    [1, 'male', [null, 950, null]], [1, 'female', [null, 900, null]],
    [4, 'male', [null, 1300, null]], [4, 'female', [null, 1250, null]],
    [6, 'male', [1350, 1550, 1750]], [6, 'female', [1250, 1450, 1650]],
    [8, 'male', [1600, 1850, 2100]], [8, 'female', [1500, 1700, 1900]],
    [10, 'male', [1950, 2250, 2500]], [10, 'female', [1850, 2100, 2350]],
    [13, 'male', [2300, 2600, 2900]], [13, 'female', [2150, 2400, 2700]],
    [16, 'male', [2500, 2850, 3150]], [16, 'female', [2050, 2300, 2550]],
    [23, 'male', [2250, 2600, 3000]], [23, 'female', [1700, 1950, 2250]],
    [40, 'male', [2350, 2750, 3150]], [40, 'female', [1750, 2050, 2350]],
    [57, 'male', [2250, 2650, 3000]], [57, 'female', [1700, 1950, 2250]],
    [70, 'male', [2100, 2350, 2650]], [70, 'female', [1650, 1850, 2050]],
    [80, 'male', [1850, 2250, null]], [80, 'female', [1450, 1750, null]],
  ];
  it.each(EER)('%i歳 %s：国の表の値と、おおよそ合う', (age, sex, kcal) => {
    const body: Body = { ...mama(), age, sex, ...usualSize(age, sex) };
    (['low', 'normal', 'high'] as Activity[]).forEach((activity, i) => {
      const want = kcal[i];
      if (want === null) return;
      // 表の値は 50kcal きざみ。
      expect(Math.abs(needOf({ ...body, activity }) - want)).toBeLessThanOrEqual(35);
    });
  });

  it('妊娠・授乳の分を足す', () => {
    for (const [care, kcal] of [['early', 50], ['mid', 250], ['late', 450], ['nursing', 350]] as const) {
      expect(needOf(mama({ care })) - needOf(mama())).toBeCloseTo(kcal);
    }
  });

  it('子どもの体重が平均から大きく離れていても、極端な量にならない', () => {
    const kid = { ...mama(), age: 8, ...usualSize(8, 'female') };
    expect(needOf({ ...kid, weightKg: 15 })).toBeGreaterThan(needOf(kid) * 0.7);
    expect(needOf({ ...kid, weightKg: 80 })).toBeLessThan(needOf(kid) * 1.45);
  });
});

describe('目安の範囲', () => {
  it('筋トレは、たんぱく質を体重1kgあたり1.6gにする（量は増やさない）', () => {
    const body = papa({ goal: 'build' });
    expect(zonesOf(body).protein.from).toBeCloseTo(112);
    expect(targetOf(body)).toBe(targetOf(papa()));
  });
  it('ダイエットでも、たんぱく質は減らさない', () => {
    expect(zonesOf(mama({ goal: 'slim' })).protein.from).toBeCloseTo(zonesOf(mama()).protein.from);
    expect(zonesOf(mama({ goal: 'slim' })).fat.to).toBeLessThan(zonesOf(mama()).fat.to ?? 0);
  });
  it('野菜・食塩・食物繊維は、国の目標', () => {
    expect(zonesOf(mama())).toMatchObject({ veg: { from: 350 }, salt: { to: 6.5 }, fiber: { from: 18 } });
    expect(zonesOf(papa())).toMatchObject({ salt: { to: 7.5 }, fiber: { from: 22 } });
    expect(zonesOf({ ...mama(), age: 4, ...usualSize(4, 'female') }).veg.from).toBeLessThan(220);
  });
});

describe('選べる目的と、食べる時間（安全のための決まり）', () => {
  it('大人は、ぜんぶ選べる', () => {
    expect(goalChoices(mama())).toEqual(['keep', 'slim', 'build', 'health']);
    expect(eatHourChoices(mama())).toEqual([12, 10, 8]);
  });
  it('18歳より下は、どちらも選べない', () => {
    const teen = mama({ age: 17 });
    expect(goalChoices(teen)).toEqual(['keep']);
    expect(eatHourChoices(teen)).toEqual([]);
  });
  it('妊娠・授乳中は、ダイエットと、食べる時間を選べない', () => {
    for (const care of ['early', 'mid', 'late', 'nursing'] as const) {
      expect(goalChoices(mama({ care }))).not.toContain('slim');
      expect(eatHourChoices(mama({ care }))).toEqual([]);
    }
  });
  it('減らすとやせすぎになる人は、ダイエットを選べない。もうやせている人は、食べる時間も選べない', () => {
    const near = mama({ weightKg: 47 }); // BMI 18.8（3%減らすと 18.3）
    expect(goalChoices(near)).not.toContain('slim');
    expect(eatHourChoices(near)).toEqual([12, 10, 8]);
    expect(eatHourChoices(mama({ weightKg: 45 }))).toEqual([]); // BMI 18.0
  });
  it('年齢で、やせすぎの線が変わる（70歳は BMI 21.5）', () => {
    const body = mama({ age: 70, weightKg: 54 }); // BMI 21.6
    expect(goalChoices(body)).not.toContain('slim');
    expect(goalChoices(mama({ age: 40, weightKg: 54 }))).toContain('slim');
  });
  it('65歳からは、12時間だけ', () => {
    expect(eatHourChoices(mama({ age: 66 }))).toEqual([12]);
    expect(fitWindow(mama({ age: 66 }), { start: 12, hours: 8 })).toMatchObject({ hours: 12 });
  });
  it('食べる時間には、夕食（19時ごろ）が必ず入る', () => {
    for (const hours of [12, 10, 8] as const) {
      expect(fitWindow(mama(), firstWindow(hours))).toEqual(firstWindow(hours));
      for (let start = 0; start < 24; start++) {
        const w = fitWindow(mama(), { start, hours });
        expect(w && w.start + w.hours).toBeGreaterThanOrEqual(19);
        expect(w && w.start + w.hours).toBeLessThanOrEqual(22);
      }
    }
  });
  it('量や回数を減らす物を選ぶときだけ、確かめる', () => {
    expect(needsCheck(mama())).toBe(false);
    expect(needsCheck(mama({ goal: 'build', window: { start: 7, hours: 12 } }))).toBe(false);
    expect(needsCheck(mama({ goal: 'slim' }))).toBe(true);
    expect(needsCheck(mama({ window: { start: 12, hours: 8 } }))).toBe(true);
  });
  it('年齢・体重を変えて、選べなくなった目的と時間は外す', () => {
    const body = mama({ goal: 'slim', window: { start: 12, hours: 8 } });
    const thin = fitBody({ ...body, weightKg: 44 }, 'adult');
    expect(thin?.goal).toBe('keep');
    expect(thin?.window).toBeUndefined();
    expect(fitBody({ ...body, care: 'mid' }, 'adult')).toMatchObject({ goal: 'keep', care: 'mid' });
    expect(fitBody(body, 'child')).toMatchObject({ age: 12, goal: 'keep', weightKg: 58 });
    expect(fitBody(body, 'infant')).toBeUndefined();
  });
  it('はじめのめやすは、いまの体重の3%減。ちょうどよい体重の範囲は大人だけ', () => {
    expect(slimWeight(mama())).toBe(56.3);
    expect(weightRange(mama())).toEqual([46.2, 62.1]);
    expect(weightRange(mama({ age: 12 }))).toBeNull();
  });
});

describe('夕食の1人分の大きさ', () => {
  const member = (body?: Body, ageBand: Member['ageBand'] = 'adult'): Member => ({ id: 'm', nickname: 'テスト', ageBand, exclusions: [], ...(body ? { body } : {}) });

  it('体の情報がない人は、これまでどおり', () => {
    expect(portionOf(member())).toBe(1);
    expect(portionOf(member(undefined, 'child'))).toBe(0.7);
    expect(portionOf(member(undefined, 'preschool'))).toBe(0.5);
    expect(portionOf(member(undefined, 'infant'))).toBe(0);
  });
  it('必要な量に合わせて、大きさが変わる', () => {
    expect(portionOf(member(mama()))).toBe(0.9);
    expect(portionOf(member(papa()))).toBe(1.2);
    expect(portionOf(member(mama({ goal: 'slim' })))).toBe(0.8);
    expect(portionOf(member(papa({ goal: 'build' })))).toBe(1.3);
    const boy = firstBody('preschool', 'male', TODAY) as Body;
    expect(portionOf(member(boy, 'preschool'))).toBe(0.6);
  });
  it('朝を食べない人は、残りの食事が少し多くなる', () => {
    const body = mama({ window: { start: 12, hours: 8 } });
    expect(windowSkipsBreakfast(body.window)).toBe(true);
    expect(portionOf(member(body))).toBe(1.2);
    expect(dinnerKcal(body)).toBeCloseTo(dinnerKcal(mama()) * 1.25);
    expect(portionOf(member(mama({ usual: { breakfast: { foods: [] } } })))).toBe(1.2);
    expect(windowSkipsBreakfast({ start: 7, hours: 12 })).toBe(false);
  });
  it('家族の合計（買い物・作り方の量）も変わる', () => {
    const household = { members: [member(papa()), { ...member(mama({ goal: 'slim' })), id: 'n' }, { ...member(undefined, 'child'), id: 'c' }] } as Household;
    expect(servingsFor(household)).toBe(2.7);
    expect(servingsFor(household, ['m'])).toBe(1.5);
  });
});

describe('記録', () => {
  it('1年たつと、年齢が1つ増える', () => {
    const body = mama();
    expect(ageBody(body, 'adult', '2027-12-28')).toBe(body);
    expect(ageBody(body, 'adult', '2027-12-29').age).toBe(39);
    expect(ageBody(body, 'adult', '2029-12-29').age).toBe(41);
    expect(ageBody({ ...body, age: 5 }, 'preschool', '2027-12-29').age).toBe(5); // 区分の中に収める
  });
  it('65歳になったら、8時間・10時間は12時間に。やせている人は、ダイエットを終える', () => {
    const body = mama({ age: 64, goal: 'slim', window: { start: 12, hours: 8 } });
    expect(ageBody(body, 'adult', '2027-12-28')).toBe(body);
    expect(ageBody(body, 'adult', '2027-12-29')).toMatchObject({ age: 65, goal: 'slim', window: { start: 10, hours: 12 } });
    // 65歳からは、やせの線が上がる（BMI 21.5）
    const light = ageBody({ ...body, weightKg: 53 }, 'adult', '2027-12-29');
    expect(light.goal).toBe('keep');
    expect(light.window).toBeUndefined();
  });
  it('古い食べた記録を片づける', () => {
    const body = mama({ log: { '2026-11-01': { lunch: { foods: ['ramen'] } }, '2026-12-28': { lunch: { foods: ['curry'] } } } });
    expect(Object.keys(ageBody(body, 'adult', TODAY).log ?? {})).toEqual(['2026-12-28']);
  });
  it('読み込みの検査', () => {
    expect(isBody(mama())).toBe(true);
    expect(isBody(mama({ window: { start: 12, hours: 8 }, usual: { lunch: { foods: ['ramen'], size: 'l' } }, weights: [{ date: TODAY, kg: 58 }], log: { [TODAY]: { snack: { foods: [] } } }, rice: 0.8, quiet: true }))).toBe(true);
    for (const bad of [
      null, [], {}, { ...mama(), sex: 'x' }, { ...mama(), weightKg: '58' }, { ...mama(), heightCm: 0 }, { ...mama(), goal: 'fast' },
      { ...mama(), window: { start: 12, hours: 9 } }, { ...mama(), log: { きのう: {} } }, { ...mama(), usual: { lunch: { foods: 'ramen' } } }, { ...mama(), weights: [{ date: TODAY }] },
    ]) {
      expect(isBody(bad)).toBe(false);
    }
  });
});
