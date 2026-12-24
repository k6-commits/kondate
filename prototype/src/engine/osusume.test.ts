// 「今週のおすすめ」の3つの案：約束（アレルギー・予算・旬・7日以内の同じ主菜）と、希望の当てはめ、1日の替え方、決めたときの保存。
// 料理が増えても直さなくてよいように、料理の名前ではなく、約束を確かめる。
import { describe, expect, it } from 'vitest';
import { defaultCatalog as catalog } from '../data';
import type { AppState, OnboardingInput, OsusumePlan, OsusumeWish, Weekday } from './index';
import {
  addDays,
  applyAction,
  budgetOf,
  checkDishSafety,
  checkOsusumePlan,
  cookTimeOf,
  createInitialState,
  decideOsusume,
  defaultOsusumeWish,
  diffDays,
  findDish,
  osusumeKeptDates,
  osusumeOptions,
  osusumePlans,
  osusumeState,
  osusumeStoreCost,
  osusumeWeeks,
  swapOsusumeDay,
  trialReport,
  useUpChoices,
  weekCost,
  weekdayOf,
} from './index';
import { osusumeInternals } from './osusume';

const MON = '2027-01-18';
const member = (nickname: string, ageBand: string, allergens: string[] = []) => ({
  nickname,
  ageBand,
  role: 'parent',
  exclusions: allergens.map((id) => ({ type: 'allergen', id })),
});
const input = (members: unknown[], more: object = {}) =>
  ({ members, shoppingWeekdays: [0, 3], favoriteDishIds: ['shogayaki', 'karaage', 'nikujaga', 'curry_rice'], customFavoriteNames: [], plan: 'free', ...more }) as unknown as OnboardingInput;
const FOUR = [member('ママ', 'adult'), member('パパ', 'adult'), member('はると', 'child'), member('ゆい', 'preschool')];
const ALLERGY = [member('ママ', 'adult'), member('パパ', 'adult'), member('はると', 'child', ['shrimp', 'peanut']), member('ゆい', 'preschool', ['egg'])];
const STRICT = [member('ママ', 'adult'), member('はると', 'child', ['egg', 'milk', 'wheat'])];
const start = (members: unknown[] = FOUR, today = MON, more: object = {}): AppState => createInitialState(input(members, more), catalog, today);
const wishOf = (s: AppState, more: Partial<OsusumeWish> = {}): OsusumeWish => ({ ...defaultOsusumeWish(s), ...more });
const heads = (p: OsusumePlan) => p.meals.map((m) => m.dishIds[0]);
const by = (plans: OsusumePlan[]) => Object.fromEntries(plans.map((p) => [p.theme, p])) as Record<OsusumePlan['theme'], OsusumePlan>;

describe('はじめの答え', () => {
  it('月曜は今週。今の設定（献立の曜日・予算・時間）が入っている', () => {
    const s = start();
    expect(defaultOsusumeWish(s)).toEqual({ weekStart: MON, weekdays: [1, 2, 3, 4, 5], budget: null, minutes: 0, countries: [], useUp: [], keepMine: true });
  });

  it('今週の残りが3日より少なければ、来週を選んでおく', () => {
    expect(defaultOsusumeWish(start(FOUR, '2027-01-20')).weekStart).toBe(MON);
    expect(defaultOsusumeWish(start(FOUR, '2027-01-21')).weekStart).toBe('2027-01-25');
    expect(defaultOsusumeWish(start(FOUR, '2027-01-23')).weekStart).toBe('2027-01-25');
  });

  it('今週は、これから作る日だけ（今日の分を作ったあとは、明日から）', () => {
    const s = start(FOUR, '2027-01-20');
    expect(osusumeWeeks(s).map((w) => [w.which, w.dates.length])).toEqual([['this', 3], ['next', 5]]);
    const cooked = applyAction(s, catalog, { type: 'cooked', date: '2027-01-20' }).state;
    expect(osusumeWeeks(cooked)[0].dates).toEqual(['2027-01-21', '2027-01-22']);
  });

  it('決めたときの国と案を、次のはじめの答えにする', () => {
    const s = start();
    const wish = wishOf(s, { countries: ['th', 'it'] });
    const plan = osusumePlans(s, catalog, wish).plans[0];
    const next = decideOsusume(s, catalog, wish, plan).state;
    expect(next.osusume).toEqual({ countries: ['th', 'it'], theme: plan.theme });
    expect(defaultOsusumeWish(next).countries).toEqual(['it', 'th']);
  });
});

describe('3つの案', () => {
  const families: [string, AppState, Partial<OsusumeWish>][] = [
    ['4人', start(), {}],
    ['4人・毎日・予算1万3千円', start(), { weekdays: [0, 1, 2, 3, 4, 5, 6], budget: 13000 }],
    ['アレルギーのある4人・30分', start(ALLERGY), { minutes: 30 }],
    ['卵・乳・小麦を食べない家族', start(STRICT, MON), {}],
    ['1人・来週', start([member('A', 'adult')], '2027-01-22'), {}],
  ];

  it.each(families)('%s：約束を守った案だけを、同じ並びで出す', (_, s, more) => {
    const wish = wishOf(s, more);
    const kept = JSON.stringify(s);
    const { plans, misses } = osusumePlans(s, catalog, wish);
    expect(JSON.stringify(s)).toBe(kept);
    expect(plans.length + misses.length).toBe(3);
    expect(plans.map((p) => p.theme)).toEqual((['world', 'save', 'quick'] as const).filter((t) => plans.some((p) => p.theme === t)));
    for (const p of plans) {
      expect(checkOsusumePlan(s, catalog, wish, p)).toBeNull();
      if (wish.budget !== null) expect(p.cost.total).toBeLessThanOrEqual(wish.budget);
      expect(p.reasons.length).toBeGreaterThan(0);
      expect(p.source).toBe('rules');
      expect(p.meals.map((m) => weekdayOf(m.date)).sort()).toEqual([...wish.weekdays].sort());
      const mains = heads(p);
      expect(new Set(mains).size).toBe(mains.length);
      for (const m of p.meals) {
        expect(m.dishIds.length).toBeGreaterThan(0);
        for (const id of m.dishIds) expect(checkDishSafety(findDish(s, catalog, id)!, s.household, catalog).status, id).not.toBe('excluded');
      }
      // 食費と時間は、案を入れた週を「今週の献立」の画面と同じに数えたもの。
      expect(p.cost.total).toBe(weekCost(osusumeState(s, catalog, wish, p), catalog, wish.weekStart).total);
      expect(p.average).toBeLessThanOrEqual(p.longest);
    }
  });

  it('節約の週がいちばん安く、早く作れる週がいちばん早い。料理は、案ごとに変える', () => {
    const s = start();
    const plans = osusumePlans(s, catalog, wishOf(s)).plans;
    const { world, save, quick } = by(plans);
    expect(save.cost.total).toBeLessThan(Math.min(world.cost.total, quick.cost.total));
    expect(quick.average).toBeLessThan(Math.min(world.average, save.average));
    const all = plans.flatMap(heads);
    expect(new Set(all).size).toBeGreaterThanOrEqual(all.length - 1);
  });

  it('世界めぐりの週は、ラクする日のほかが国の料理の日。札と理由に、国の数や名前が出る', () => {
    const s = start();
    const { world } = by(osusumePlans(s, catalog, wishOf(s)).plans);
    const normal = world.meals.filter((m) => m.kind === 'normal');
    expect(normal.length).toBeGreaterThanOrEqual(3);
    expect(normal.every((m) => m.country && findDish(s, catalog, m.dishIds[0])!.genre === m.country)).toBe(true);
    expect(new Set(normal.map((m) => m.country)).size).toBe(normal.length);
    expect(world.title).toBe('世界めぐりの週');
    expect(world.badge).toMatch(/[2-7]か国/);
  });

  it('同じ希望なら同じ案。「ほかの案」（turn）では、別の案になる', () => {
    const s = start();
    const wish = wishOf(s);
    const first = osusumePlans(s, catalog, wish).plans;
    expect(osusumePlans(s, catalog, wish).plans).toEqual(first);
    const other = osusumePlans(s, catalog, wish, { turn: 1, avoid: first.flatMap(heads) }).plans;
    const seen = new Set(first.flatMap(heads));
    expect(other.flatMap(heads).filter((id) => seen.has(id)).length).toBeLessThanOrEqual(3);
  });
});

describe('希望の当てはめ', () => {
  it('予算の中で組めないときは、案を出さず、「あといくら」を出す。その額なら、必ず組める', () => {
    const s = start();
    const wish = wishOf(s, { budget: 1200 });
    const { plans, misses } = osusumePlans(s, catalog, wish);
    expect(plans).toEqual([]);
    expect(misses).toHaveLength(3);
    for (const m of misses) {
      expect(m.kind).toBe('budget');
      expect(m.short).toBe(m.needed - 1200);
      expect(m.needed % 100).toBe(0);
      const again = osusumePlans(s, catalog, { ...wish, budget: m.needed });
      expect(again.plans.map((p) => p.theme)).toContain(m.theme);
      // 足りない額は、いまの予算の額によらない。
      expect(osusumePlans(s, catalog, { ...wish, budget: 1000 }).misses.find((x) => x.theme === m.theme)!.needed).toBe(m.needed);
    }
  });

  it('国を選ぶと、その国の料理と題名になる', () => {
    const s = start();
    const one = by(osusumePlans(s, catalog, wishOf(s, { countries: ['kr'] })).plans);
    expect(one.world.title).toBe('韓国の週');
    expect(one.world.badge).toBeNull();
    expect(one.world.meals.filter((m) => m.country).every((m) => m.country === 'kr')).toBe(true);
    const two = by(osusumePlans(s, catalog, wishOf(s, { countries: ['it', 'th'] })).plans);
    expect(two.world.title).toBe('イタリアとタイの週');
    expect(new Set(two.world.meals.map((m) => m.country).filter(Boolean))).toEqual(new Set(['it', 'th']));
    // ほかの案にも、選んだ国の料理を入れる。
    expect(two.quick.meals.some((m) => m.country === 'it' || m.country === 'th')).toBe(true);
  });

  it('選んだ国に、この家族に出せる料理がなければ、その案だけ出さない', () => {
    const s = start(STRICT);
    const { plans, misses } = osusumePlans(s, catalog, wishOf(s, { countries: ['it'] }));
    expect(misses).toEqual([{ theme: 'world', title: 'イタリアの週', kind: 'dishes', needed: 0, short: 0 }]);
    expect(plans.map((p) => p.theme)).toEqual(['save', 'quick']);
  });

  it('作る時間の上限の中で組む。こえる日があれば、over に入れる', () => {
    const s = start();
    for (const p of osusumePlans(s, catalog, wishOf(s, { minutes: 30 })).plans) {
      expect(p.over).toEqual([]);
      expect(p.longest).toBeLessThanOrEqual(30);
    }
    const { quick } = by(osusumePlans(s, catalog, wishOf(s, { minutes: 15 })).plans);
    expect(quick.longest <= 15 || quick.over.length > 0).toBe(true);
  });

  it('使い切りたい物を使い、理由に書く', () => {
    const s = start();
    const wish = wishOf(s, { useUp: ['cabbage', 'egg'] });
    for (const p of osusumePlans(s, catalog, wish).plans) {
      const used = new Set(p.meals.flatMap((m) => m.dishIds.flatMap((id) => findDish(s, catalog, id)!.ingredients.map((i) => i.ingredientId))));
      expect(used.has('cabbage') || used.has('egg'), p.title).toBe(true);
      expect(p.reasons.join()).toMatch(/(キャベツ|卵).*(使い切ります|使います)/);
    }
  });

  it('「使い切りたい物」は、在庫の記録にある物が先。どれも、料理に使える食材', () => {
    const s = start();
    s.inventory = [{ ingredientId: 'spinach', level: 'some', acquiredOn: MON, frozen: false }];
    const xs = useUpChoices(s, catalog, wishOf(s));
    expect(xs[0]).toEqual({ id: 'spinach', name: 'ほうれん草', inStock: true });
    expect(xs.length).toBeGreaterThanOrEqual(8);
    expect(new Set(xs.map((x) => x.id)).size).toBe(xs.length);
    for (const id of osusumeInternals.OFTEN_LEFT) {
      const ing = catalog.ingredientById.get(id);
      expect(ing, id).toBeDefined();
      expect(ing!.pantry, id).toBeFalsy();
    }
  });

  it('自分で決めた日は残す（残さないことも選べる）', () => {
    const s0 = start();
    const wed = '2027-01-20';
    const pick = catalog.dishes.find((d) => d.name === '鮭の塩焼き')!;
    const s = structuredClone(s0);
    const meal = s.meals.find((m) => m.date === wed)!;
    Object.assign(meal, { dishIds: [pick.id], kind: 'normal', changedBy: 'user' });
    const wish = wishOf(s);
    expect(osusumeKeptDates(s, catalog, wish)).toEqual([wed]);
    for (const p of osusumePlans(s, catalog, wish).plans) expect(p.meals.find((m) => m.date === wed)!.dishIds).toEqual([pick.id]);
    const free = osusumePlans(s, catalog, { ...wish, keepMine: false }).plans;
    expect(free.some((p) => p.meals.find((m) => m.date === wed)!.dishIds[0] !== pick.id)).toBe(true);
  });
});

describe('1日だけ替える', () => {
  const s = start();
  const wish = wishOf(s, { budget: 7000 });
  const { world, quick } = by(osusumePlans(s, catalog, wish).plans);

  it('ほかの料理の候補は、予算の中で、今の料理と違うもの。替えると、その日だけが変わり、食費も数え直す', () => {
    for (const plan of [world, quick]) {
      for (const { date, dishIds } of plan.meals) {
        const options = osusumeOptions(s, catalog, wish, plan, date);
        expect(options.length, `${plan.title} ${date}`).toBeGreaterThan(0);
        expect(options.every((o) => o[0] !== dishIds[0])).toBe(true);
        const next = swapOsusumeDay(s, catalog, wish, plan, date, options[0]);
        expect(checkOsusumePlan(s, catalog, wish, next)).toBeNull();
        expect(next.meals.filter((m, i) => m.dishIds.join() !== plan.meals[i].dishIds.join()).map((m) => m.date)).toEqual([date]);
        expect(next.meals.find((m) => m.date === date)!.changedBy).toBe('user');
        expect(next.cost.total).toBe(weekCost(osusumeState(s, catalog, wish, next), catalog, wish.weekStart).total);
        expect(next.cost.total).toBeLessThanOrEqual(7000);
        expect(next.title).toBe(plan.title);
      }
    }
  });

  it('世界めぐりの週では、替えた料理の国を、その日の国にする', () => {
    const day = world.meals.find((m) => m.country)!;
    const next = swapOsusumeDay(s, catalog, wish, world, day.date, osusumeOptions(s, catalog, wish, world, day.date)[0]);
    const now = next.meals.find((m) => m.date === day.date)!;
    expect(now.country).toBe(findDish(s, catalog, now.dishIds[0])!.genre);
  });

  it('見せた主菜（tried）は、もう出さない', () => {
    const { date } = quick.meals[0];
    const [first] = osusumeOptions(s, catalog, wish, quick, date);
    expect(osusumeOptions(s, catalog, wish, quick, date, [first[0]]).some((o) => o[0] === first[0])).toBe(false);
  });
});

describe('案に決める', () => {
  const s = start();
  const wish = wishOf(s, { budget: 10000, minutes: 45, weekdays: [1, 2, 3, 4, 5, 6] as Weekday[], countries: ['kr', 'vn'] });
  const { plans } = osusumePlans(s, catalog, wish);
  const plan = by(plans).world;
  const { state: next, replies, ok } = decideOsusume(s, catalog, wish, plan);

  it('その週の献立が案のとおりになり、買い物リストも作り直す。食費も、案に出した額になる', () => {
    expect(ok).toBe(true);
    expect(next.meals.filter((m) => m.date >= MON && m.date <= addDays(MON, 6)).map((m) => [m.date, ...m.dishIds])).toEqual(plan.meals.map((m) => [m.date, ...m.dishIds]));
    expect(weekCost(next, catalog, MON).total).toBe(plan.cost.total);
    const needs = new Set(next.shopping.flatMap((l) => l.items.map((i) => i.ingredientId)));
    const fresh = plan.meals.flatMap((m) => m.dishIds.flatMap((id) => findDish(s, catalog, id)!.ingredients)).filter((i) => !catalog.ingredientById.get(i.ingredientId)!.pantry);
    expect(fresh.every((i) => needs.has(i.ingredientId))).toBe(true);
    expect(osusumeStoreCost(s, catalog, wish, plan)).toBeGreaterThan(plan.cost.dinners * 0.8);
  });

  it('予算・時間・献立の曜日を、家族の設定に入れる。国と案は、次のおすすめのために覚える', () => {
    const { settings } = next.household;
    expect(budgetOf(settings)).toBe(10000);
    expect(cookTimeOf(settings)).toBe(45);
    expect([...settings.dinnerWeekdays].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(next.osusume).toEqual({ countries: ['kr', 'vn'], theme: 'world' });
    // 「世界の料理」の設定（週に何日）は、そのまま。
    expect(settings.world).toEqual(s.household.settings.world);
  });

  it('トークに、決めたことと献立を残す。書き込みの数（試用の記録）には入れない', () => {
    expect(replies.length).toBeGreaterThan(0);
    const text = next.chat.slice(s.chat.length).map((m) => m.text).join('\n');
    expect(text).toContain(`「${plan.title}」に決めた`);
    expect(text).toContain('6日分');
    const [a, b] = [trialReport(s, catalog), trialReport(next, catalog)];
    expect(b.talk.messages).toBe(a.talk.messages);
    expect(b.talk.unreadable).toBe(a.talk.unreadable);
    expect(b.safetyViolations).toBe(0);
  });

  it('案を作ったあとに家族のアレルギーが変わったら、決めずに、作り直してもらう', () => {
    const changed = structuredClone(s);
    const used = new Set(plan.meals.flatMap((m) => m.dishIds.flatMap((id) => findDish(s, catalog, id)!.ingredients.map((i) => i.ingredientId))));
    const allergen = [...used].flatMap((id) => catalog.ingredientById.get(id)!.allergens)[0];
    changed.household.members[2].exclusions.push({ type: 'allergen', id: allergen } as never);
    expect(checkOsusumePlan(changed, catalog, wish, plan)).toMatch(/アレルギー/);
    const r = decideOsusume(changed, catalog, wish, plan);
    expect(r.ok).toBe(false);
    expect(r.state.meals).toEqual(changed.meals);
    expect(r.state.household).toEqual(changed.household);
    expect(r.replies.map((m) => m.text).join()).toMatch(/作り直してください/);
  });

  it('前後の週の同じ主菜とは、7日より離す', () => {
    const s2 = start(FOUR, '2027-01-22');
    const w2 = wishOf(s2);
    expect(w2.weekStart).toBe('2027-01-25');
    const before = s2.meals.filter((m) => m.date < w2.weekStart);
    for (const p of osusumePlans(s2, catalog, w2).plans) {
      for (const m of p.meals) for (const b of before) if (b.dishIds[0] === m.dishIds[0]) expect(diffDays(m.date, b.date)).toBeGreaterThan(7);
    }
  });
});
