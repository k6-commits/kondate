import { describe, expect, it } from 'vitest';
import type { Activity, Body, Household, Member, Sex } from './types';
import {
  ageMember,
  agedNote,
  askOf,
  bandAt,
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
  noteBody,
  portionOf,
  slimWeight,
  targetOf,
  usualSize,
  wasChecked,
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
  it('量や回数を減らす物と、たんぱく質を増やす物（筋トレ）を選ぶときは、確かめる', () => {
    expect(needsCheck(mama())).toBe(false);
    expect(needsCheck(mama({ goal: 'health', window: { start: 7, hours: 12 } }))).toBe(false);
    expect(needsCheck(mama({ goal: 'slim' }))).toBe(true);
    expect(needsCheck(mama({ goal: 'build' }))).toBe(true);
    expect(needsCheck(mama({ window: { start: 12, hours: 8 } }))).toBe(true);
  });
  it('1人に1度だけ聞く。前からの記録で、ダイエットや8時間を選んでいる人には、もう聞いてある。筋トレの人には、まだ', () => {
    expect(wasChecked(mama())).toBe(false);
    expect(wasChecked(mama({ goal: 'slim' }))).toBe(true);
    expect(wasChecked(mama({ window: { start: 12, hours: 8 } }))).toBe(true);
    expect(wasChecked(mama({ goal: 'build' }))).toBe(false);
    expect(wasChecked(mama({ goal: 'build', checked: true }))).toBe(true);
    // やめて、また始めても聞かない
    expect(noteBody(mama({ goal: 'slim' }), mama({ goal: 'keep' }), TODAY).checked).toBe(true);
    expect(noteBody(mama(), mama({ goal: 'health' }), TODAY)).not.toHaveProperty('checked');
  });
  it('年齢・体重を変えて、選べなくなった目的と時間は外す', () => {
    const body = mama({ goal: 'slim', window: { start: 12, hours: 8 } });
    const thin = fitBody({ ...body, weightKg: 44 }, 'adult');
    expect(thin?.goal).toBe('keep');
    expect(thin?.window).toBeUndefined();
    expect(fitBody({ ...body, care: 'mid' }, 'adult')).toMatchObject({ goal: 'keep', care: 'mid' });
    expect(fitBody(body, 'child')).toMatchObject({ age: 12, goal: 'keep', weightKg: 58 });
    expect(fitBody(body, 'infant')).toBeUndefined();
    // 外した物の控えは、残さない
    expect(fitBody({ ...body, care: 'mid', careOn: TODAY, slimKg: 58 }, 'adult')).toMatchObject({ care: 'mid', careOn: TODAY });
    expect(fitBody({ ...body, care: 'mid', careOn: TODAY, slimKg: 58 }, 'adult')).not.toHaveProperty('slimKg');
    expect(fitBody({ ...body, age: 70, care: 'mid', careOn: TODAY }, 'adult')).not.toHaveProperty('careOn');
  });
});

describe('減量のめやす', () => {
  it('はじめたときの体重の3%減。ちょうどよい体重の範囲は大人だけ', () => {
    expect(slimWeight(mama())).toBe(56.3);
    expect(weightRange(mama())).toEqual([46.2, 62.1]);
    expect(weightRange(mama({ age: 12 }))).toBeNull();
    // 減っていっても、増えても、めやすは動かない
    const start = noteBody(mama(), mama({ goal: 'slim' }), TODAY);
    expect(start.slimKg).toBe(58);
    expect(slimWeight({ ...start, weightKg: 57 })).toBe(56.3);
    expect(slimWeight({ ...start, weightKg: 60, weights: [{ date: TODAY, kg: 60 }] })).toBe(56.3);
  });
  it('ずっと前の、やせていたときの記録からは引かない。ちょうどよい体重の下には、しない', () => {
    // 165cm の人の範囲は 50.4kg から。はじめの記録（50.5kg）の3%減は 49.0kg で、やせすぎになる
    const tall = (over: Partial<Body>) => mama({ heightCm: 165, weightKg: 58, weights: [{ date: '2026-06-01', kg: 50.5 }, { date: TODAY, kg: 58 }], ...over });
    expect(weightRange(tall({}))?.[0]).toBe(50.4);
    expect(noteBody(tall({}), tall({ goal: 'slim' }), TODAY).slimKg).toBe(58);
    expect(slimWeight(noteBody(tall({}), tall({ goal: 'slim' }), TODAY))).toBe(56.3);
    // 控えのない前からの記録は、いちばん重かった記録から（きつくならないように）
    expect(slimWeight(tall({ goal: 'slim' }))).toBe(56.3);
    expect(slimWeight(tall({ goal: 'slim', slimKg: 51 }))).toBe(50.4);
  });
  it('やめたら控えを消し、また始めたら、そのときの体重から', () => {
    const slim = mama({ goal: 'slim', slimKg: 58, weightKg: 56 });
    expect(noteBody(slim, { ...slim, goal: 'keep' }, TODAY)).not.toHaveProperty('slimKg');
    expect(noteBody({ ...slim, goal: 'keep', slimKg: undefined }, { ...slim, goal: 'slim' }, TODAY).slimKg).toBe(56);
    // 続けているあいだは、そのまま。控えのない前からの記録には、ここで付ける
    expect(noteBody(slim, { ...slim, weightKg: 55.5 }, TODAY).slimKg).toBe(58);
    const old = mama({ goal: 'slim', weights: [{ date: '2026-12-01', kg: 59 }, { date: TODAY, kg: 58 }] });
    expect(noteBody(old, { ...old, weightKg: 57 }, TODAY).slimKg).toBe(59);
  });
});

describe('妊娠・授乳の時期', () => {
  const on = (care: Body['care'], careOn?: string) => mama({ care, ...(careOn ? { careOn } : {}) });
  it('選んだ日を控える。同じ時期のままなら、日は変えない', () => {
    expect(noteBody(mama(), on('early'), TODAY).careOn).toBe(TODAY);
    expect(noteBody(on('early', '2026-12-01'), on('early', '2026-12-01'), TODAY).careOn).toBe('2026-12-01');
    expect(noteBody(on('early', '2026-12-01'), on('mid', '2026-12-01'), TODAY).careOn).toBe(TODAY);
    expect(noteBody(on('early', '2026-12-01'), mama({ careOn: '2026-12-01' }), TODAY)).not.toHaveProperty('careOn');
    // 「まだ同じ時期」と答えた日は、画面が新しくする
    expect(noteBody(on('early', '2026-12-01'), on('early', TODAY), TODAY).careOn).toBe(TODAY);
  });
  it('妊娠中は4週間ごと、授乳中は12週間ごとに、もう一度聞く。アプリは、時期を進めない', () => {
    const start = '2026-12-01';
    for (const care of ['early', 'mid', 'late'] as const) {
      expect(askOf(on(care, start), '2026-12-28')).toBeNull();
      expect(askOf(on(care, start), '2026-12-29')).toBe('care');
    }
    expect(askOf(on('nursing', start), '2027-02-22')).toBeNull();
    expect(askOf(on('nursing', start), '2027-02-23')).toBe('care');
    expect(ageMember({ id: 'm', nickname: 'ママ', ageBand: 'adult', exclusions: [], body: on('early', start) }, '2027-12-29').body?.care).toBe('early');
  });
  it('控えのない前からの記録は、体を入れた日から数える', () => {
    expect(askOf(mama({ care: 'mid', ageOn: '2026-11-01' }), '2026-12-29')).toBe('care');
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

describe('日がたったとき', () => {
  const who = (body: Body, ageBand: Member['ageBand'] = 'adult', nickname = 'ママ'): Member => ({ id: 'm', nickname, ageBand, role: 'child', exclusions: [], body });
  const later = (body: Body, today: string, band?: Member['ageBand']) => ageMember(who(body, band), today);

  it('1年たつと、年齢が1つ増える', () => {
    const member = who(mama());
    expect(ageMember(member, '2027-12-28')).toBe(member);
    expect(ageMember(member, '2027-12-29').body?.age).toBe(39);
    expect(ageMember(member, '2029-12-29').body?.age).toBe(41);
    const none: Member = { id: 'n', nickname: 'x', ageBand: 'child', exclusions: [] };
    expect(ageMember(none, '2029-12-29')).toBe(none);
  });
  it('育つ人は、幼児 → 小学生 → 中高生 → 大人と、区分も進む（続柄は変えない）', () => {
    const at = (age: number, band: Member['ageBand']) => {
      const next = later(mama({ age, ...usualSize(age, 'female') }), '2027-12-29', band);
      return [next.ageBand, next.body?.age, next.role];
    };
    expect(at(4, 'preschool')).toEqual(['preschool', 5, 'child']);
    expect(at(5, 'preschool')).toEqual(['child', 6, 'child']);
    expect(at(11, 'child')).toEqual(['child', 12, 'child']);
    expect(at(12, 'child')).toEqual(['teen', 13, 'child']);
    expect(at(17, 'teen')).toEqual(['teen', 18, 'child']);
    expect(at(18, 'teen')).toEqual(['adult', 19, 'child']);
    expect(at(98, 'adult')).toEqual(['adult', 99, 'child']);
    expect(at(99, 'adult')).toEqual(['adult', 99, 'child']);
    // 5歳で入れた子は、4年たつと9歳。必要な量も増える
    const kid = mama({ age: 5, ...usualSize(5, 'female') });
    const grown = later(kid, '2030-12-29', 'preschool');
    expect(grown).toMatchObject({ ageBand: 'child', body: { age: 9 } });
    expect(targetOf(grown.body as Body)).toBeGreaterThan(targetOf(kid));
  });
  it('設定で動かした年齢に合わせた区分（いまの区分に入る年齢なら、そのまま）', () => {
    expect([1, 5, 6, 12, 13, 18, 19, 99].map((a) => bandAt(a, 'preschool'))).toEqual(['preschool', 'preschool', 'child', 'child', 'teen', 'teen', 'adult', 'adult']);
    expect([11, 12, 18, 19].map((a) => bandAt(a, 'teen'))).toEqual(['child', 'teen', 'teen', 'adult']);
    expect([17, 18].map((a) => bandAt(a, 'adult'))).toEqual(['teen', 'adult']);
    expect(bandAt(30, 'infant')).toBe('infant');
  });
  it('身長と体重を、しばらく直していない子には、しるしを出す（約半年。誕生日をはさんでも消えない）', () => {
    const kid = mama({ age: 9, ...usualSize(9, 'female') });
    expect(askOf(kid, '2027-06-26')).toBeNull();
    expect(askOf(kid, '2027-06-27')).toBe('size');
    const year = later(kid, '2027-12-29', 'child').body as Body;
    expect(year).toMatchObject({ age: 10, sizeOn: TODAY });
    expect(askOf(year, '2027-12-29')).toBe('size');
    expect(askOf({ ...year, sizeOn: '2027-12-29' }, '2027-12-29')).toBeNull();
    // 大人には出さない
    expect(askOf(mama(), '2029-12-29')).toBeNull();
    expect(later(mama({ age: 17 }), '2027-12-29', 'teen').body).not.toHaveProperty('sizeOn');
  });
  it('65歳になったら、8時間・10時間は12時間に。やせている人は、ダイエットを終える', () => {
    const body = mama({ age: 64, goal: 'slim', window: { start: 12, hours: 8 } });
    expect(later(body, '2027-12-28').body).toBe(body);
    expect(later(body, '2027-12-29').body).toMatchObject({ age: 65, goal: 'slim', window: { start: 10, hours: 12 } });
    // 65歳からは、やせの線が上がる（BMI 21.5）
    const light = later({ ...body, weightKg: 53 }, '2027-12-29').body;
    expect(light?.goal).toBe('keep');
    expect(light?.window).toBeUndefined();
  });
  it('知らせるのは、目的や時間を直したときと、育つ人だけ', () => {
    const note = (body: Body, band?: Member['ageBand']) => agedNote(who(body, band), later(body, '2027-12-29', band));
    expect(note(mama())).toBe('');
    expect(note(mama({ age: 64, window: { start: 12, hours: 8 } }))).toBe('ママの年齢を1つ進めました。食べる時間は12時間にしました。');
    expect(note(mama({ age: 49, heightCm: 160, weightKg: 51.5, goal: 'slim' }))).toBe('ママの年齢を1つ進めました。目的は「いまのまま」に戻しました。');
    expect(note(mama({ age: 9, ...usualSize(9, 'female') }), 'child')).toBe('ママの年齢を1つ進めました。身長と体重も、新しくしてください。');
    expect(agedNote(who(mama()), later(mama(), TODAY))).toBe('');
  });
  it('古い食べた記録を片づける', () => {
    const body = mama({ log: { '2026-11-01': { lunch: { foods: ['ramen'] } }, '2026-12-28': { lunch: { foods: ['curry'] } } } });
    expect(Object.keys(later(body, TODAY).body?.log ?? {})).toEqual(['2026-12-28']);
  });
  it('読み込みの検査', () => {
    expect(isBody(mama())).toBe(true);
    expect(isBody(mama({ window: { start: 12, hours: 8 }, usual: { lunch: { foods: ['ramen'], size: 'l' } }, weights: [{ date: TODAY, kg: 58 }], log: { [TODAY]: { snack: { foods: [] } } }, rice: 0.8, quiet: true }))).toBe(true);
    expect(isBody(mama({ goal: 'slim', slimKg: 60, checked: true, care: 'mid', careOn: TODAY, breakfastTurns: [TODAY], sizeOn: TODAY, usual: { lunch: { foods: ['ramen'], from: TODAY } } }))).toBe(true);
    for (const bad of [
      { ...mama(), slimKg: '60' }, { ...mama(), checked: false }, { ...mama(), careOn: 'きのう' }, { ...mama(), breakfastTurns: TODAY }, { ...mama(), breakfastTurns: ['きのう'] }, { ...mama(), sizeOn: 3 }, { ...mama(), usual: { lunch: { foods: [], from: '3月' } } },
      null, [], {}, { ...mama(), sex: 'x' }, { ...mama(), weightKg: '58' }, { ...mama(), heightCm: 0 }, { ...mama(), goal: 'fast' },
      { ...mama(), window: { start: 12, hours: 9 } }, { ...mama(), log: { きのう: {} } }, { ...mama(), usual: { lunch: { foods: 'ramen' } } }, { ...mama(), weights: [{ date: TODAY }] },
    ]) {
      expect(isBody(bad)).toBe(false);
    }
  });
});
