// 献立の曜日でない日に、家族が自分で足した夕食（「いまある物で作る」で選んだ土曜など）。
// 献立を作る計算はその日を埋めないので、週の献立の作成・作り直し・曜日の変更・「今週のおすすめ」で、消したり数えまちがえたりしないこと。
import { describe, expect, it } from 'vitest';
import { defaultCatalog } from '../data';
import type { AppState, OnboardingInput, Weekday } from './index';
import {
  addDays,
  advanceDay,
  applyAction,
  createInitialState,
  decideOsusume,
  defaultOsusumeWish,
  osusumeKeptDates,
  osusumePlans,
  weekStartOf,
} from './index';
import { isExtraDinner, sortMeals } from './context';
import { rebuildMeal } from './planner';
import { MONDAY, catalog, demoInput } from './__fixtures__/catalog';

const SAT = '2026-11-14';
const NEXT_MONDAY = '2026-11-16';
const NEXT_SAT = '2026-11-21';
const texts = (r: { replies: { text: string }[] }) => r.replies.map((m) => m.text).join('\n');
const on = (s: AppState, date: string) => s.meals.find((m) => m.date === date);

/** 自分で足した夕食を入れた状態。 */
function withDinner(s: AppState, date: string, dishIds: string[], cat = catalog): AppState {
  return { ...s, meals: sortMeals([...s.meals.filter((m) => m.date !== date), rebuildMeal(s, cat, date, dishIds, { changedBy: 'user' })]) };
}

describe('献立の曜日でない日に、自分で足した夕食', () => {
  const s0 = createInitialState(demoInput(), catalog, MONDAY);

  it('土曜に自分で足した日だけを数える（献立の曜日の自分で替えた日・計算で作った日は数えない）', () => {
    const { settings } = s0.household;
    expect(isExtraDinner(settings, { date: SAT, changedBy: 'user' })).toBe(true);
    expect(isExtraDinner(settings, { date: SAT })).toBe(false);
    expect(isExtraDinner(settings, { date: MONDAY, changedBy: 'user' })).toBe(false);
  });

  it('来週の土曜に足してあっても、来週の月〜金の献立は、いつもの日に作る', () => {
    let s = withDinner(s0, NEXT_SAT, ['tofu_steak']);
    for (let i = 0; i < 5; i++) s = advanceDay(s, catalog).state;
    expect(s.today).toBe(SAT);
    expect(s.meals.filter((m) => weekStartOf(m.date) === NEXT_MONDAY).map((m) => m.date)).toEqual([
      '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', NEXT_SAT,
    ]);
    expect(on(s, NEXT_SAT)!.dishIds).toEqual(['tofu_steak']);
  });

  it('献立を作り直しても、土曜の夕食は残す', () => {
    const r = applyAction(withDinner(s0, SAT, ['tofu_steak']), catalog, { type: 'regenerate_week', weekStart: MONDAY });
    expect(on(r.state, SAT)!.dishIds).toEqual(['tofu_steak']);
    expect(texts(r)).toContain('自分で替えた日（11/14(土)）は、そのままです。');
  });

  it('家族が増えたら、土曜の夕食の人数も直す', () => {
    const s = structuredClone(withDinner(s0, SAT, ['tofu_steak']));
    const before = on(s, SAT)!.servings;
    s.household.members.push({ ...s.household.members[0], id: 'member_new', nickname: 'ばあば', exclusions: [] });
    const r = applyAction(s, catalog, { type: 'regenerate_week', weekStart: MONDAY, keepSafe: true });
    expect(on(r.state, SAT)!.servings).toBeCloseTo(before + 1, 5);
    expect(on(r.state, SAT)!.dishIds).toEqual(['tofu_steak']);
  });

  it('今の家族に出せなくなったら外して、そのことを伝える', () => {
    const s = structuredClone(withDinner(s0, SAT, ['tofu_steak']));
    s.household.members[0].exclusions.push({ type: 'ingredient', id: 'tofu' });
    const r = applyAction(s, catalog, { type: 'regenerate_week', weekStart: MONDAY, keepSafe: true });
    expect(on(r.state, SAT)).toBeUndefined();
    expect(texts(r)).toContain('11/14(土)の「豆腐ステーキ」は、今の家族に出せないので外しました。');
    expect(r.state.shopping.flatMap((l) => l.items.flatMap((i) => i.forDates))).not.toContain(SAT);
  });

  it('土曜になっていて、ほかに作り直す日がなくても、出せない夕食は外す', () => {
    const s = structuredClone(withDinner(s0, SAT, ['tofu_steak']));
    s.today = SAT;
    s.household.members[0].exclusions.push({ type: 'ingredient', id: 'tofu' });
    const r = applyAction(s, catalog, { type: 'regenerate_week', weekStart: MONDAY, keepSafe: true });
    expect(on(r.state, SAT)).toBeUndefined();
    expect(texts(r)).toContain('11/14(土)の「豆腐ステーキ」は、今の家族に出せないので外しました。');
    expect(texts(r)).not.toContain('作り直せる日がありません');
  });
});

describe('「今週のおすすめ」に決めても、自分で足した夕食は残る', () => {
  const MON = '2027-01-18';
  const [sat, nextSat] = [addDays(MON, 5), addDays(MON, 12)];
  const input = {
    members: [
      { nickname: 'ママ', ageBand: 'adult', role: 'parent', exclusions: [] },
      { nickname: 'はると', ageBand: 'child', role: 'child', exclusions: [] },
    ],
    shoppingWeekdays: [0, 3],
    favoriteDishIds: ['shogayaki'],
    customFavoriteNames: [],
    plan: 'free',
  } as unknown as OnboardingInput;
  const s = [sat, nextSat].reduce((acc, d) => withDinner(acc, d, ['tofu_steak'], defaultCatalog), createInitialState(input, defaultCatalog, MON));

  it.each([
    ['献立の曜日はそのまま', [1, 2, 3, 4, 5]],
    ['献立の曜日を変える', [1, 2, 4]],
  ])('%s', (_, weekdays) => {
    const wish = { ...defaultOsusumeWish(s), weekdays: weekdays as Weekday[], keepMine: false };
    expect(osusumeKeptDates(s, defaultCatalog, wish)).not.toContain(sat);
    const [plan] = osusumePlans(s, defaultCatalog, wish).plans;
    expect(plan.meals.map((m) => m.date)).not.toContain(sat);
    const { state: next, ok } = decideOsusume(s, defaultCatalog, wish, plan);
    expect(ok).toBe(true);
    expect(on(next, sat)?.dishIds).toEqual(['tofu_steak']);
    // もう1つの週に足した夕食も残り、まだ作る日になっていない来週の献立を、先に作ったりしない。
    expect(next.meals.filter((m) => weekStartOf(m.date) === addDays(MON, 7)).map((m) => m.date)).toEqual([nextSat]);
  });

  it('その曜日を献立の曜日に入れて、自分で決めた日を残すなら、その日のまま案に入る', () => {
    const wish = { ...defaultOsusumeWish(s), weekdays: [1, 2, 3, 4, 5, 6] as Weekday[] };
    expect(osusumeKeptDates(s, defaultCatalog, wish)).toEqual([sat]);
    const [plan] = osusumePlans(s, defaultCatalog, wish).plans;
    expect(plan.meals.find((m) => m.date === sat)?.dishIds).toEqual(['tofu_steak']);
  });
});
