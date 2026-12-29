// 「今週のおすすめ」の案を、書いてもらった希望で直す：「もっとさっぱり」「魚を増やして」「水曜は早く作れるもの」。
// 読み取りは osusume-words.test.ts。ここは、案が希望に近づくこと、約束をゆるめないこと、返事が正直なことを確かめる。
import { describe, expect, it } from 'vitest';
import { defaultCatalog as catalog } from '../data';
import type { AppState, Dish, OnboardingInput, OsusumePlan, OsusumeWish } from './index';
import { ASK_EXAMPLES, askOsusume, checkOsusumePlan, createInitialState, defaultOsusumeWish, findDish, osusumePlans, swapOsusumeDay } from './index';
import { lightness, vegetableGrams } from './traits';

const MON = '2027-01-18';
const member = (nickname: string, ageBand: string, allergens: string[] = []) => ({ nickname, ageBand, role: 'parent', exclusions: allergens.map((id) => ({ type: 'allergen', id })) });
const FOUR = [member('ママ', 'adult'), member('パパ', 'adult'), member('はると', 'child'), member('ゆい', 'preschool')];
const start = (members: unknown[] = FOUR, today = MON): AppState =>
  createInitialState(
    { members, shoppingWeekdays: [0, 3], favoriteDishIds: ['shogayaki', 'karaage', 'nikujaga', 'curry_rice'], customFavoriteNames: [], plan: 'free' } as unknown as OnboardingInput,
    catalog,
    today,
  );

interface Case {
  s: AppState;
  wish: OsusumeWish;
  plans: Record<OsusumePlan['theme'], OsusumePlan>;
}
function make(s = start(), more: Partial<OsusumeWish> = {}): Case {
  const wish = { ...defaultOsusumeWish(s), ...more };
  const { plans } = osusumePlans(s, catalog, wish);
  return { s, wish, plans: Object.fromEntries(plans.map((p) => [p.theme, p])) as Case['plans'] };
}
const base = make();
/** 書いて直す。直した案は、いつも約束を守っている。 */
function ask(text: string, plan: OsusumePlan = base.plans.save, c: Case = base) {
  const kept = JSON.stringify([c.s, plan]);
  const r = askOsusume(c.s, catalog, c.wish, plan, text);
  expect(JSON.stringify([c.s, plan])).toBe(kept);
  if (r.plan) {
    expect(checkOsusumePlan(c.s, catalog, c.wish, r.plan)).toBeNull();
    expect(r.changed.length).toBeGreaterThan(0);
    const moved = r.plan.meals.filter((m, i) => m.dishIds.join() !== plan.meals[i].dishIds.join()).map((m) => m.date);
    expect(r.changed).toEqual(moved);
    expect(r.plan.theme).toBe(plan.theme);
  } else expect(r.changed).toEqual([]);
  return r;
}
const mains = (p: OsusumePlan): Dish[] => p.meals.map((m) => findDish(base.s, catalog, m.dishIds[0])!);
const dishes = (p: OsusumePlan): Dish[] => p.meals.flatMap((m) => m.dishIds.map((id) => findDish(base.s, catalog, id)!));
const count = (p: OsusumePlan, f: (d: Dish) => boolean) => mains(p).filter(f).length;
const light = (p: OsusumePlan) => mains(p).reduce((a, d) => a + lightness(d, base.s.household, catalog), 0);
const greens = (p: OsusumePlan) => dishes(p).reduce((a, d) => a + vegetableGrams(d, base.s.household, catalog), 0);

describe('希望に近づける', () => {
  it('もっとさっぱり：さっぱりした料理が増える', () => {
    const r = ask('もっとさっぱり');
    expect(light(r.plan!)).toBeGreaterThan(light(base.plans.save));
    expect(r.reply).toContain('さっぱりした料理を増やしました');
  });

  it('魚を増やして：魚の日が増えて、同じ魚は続けない。返事に、増えた日数と替わった日の料理が出る', () => {
    const plan = base.plans.save;
    const fish = (d: Dish) => d.protein === 'fish';
    const r = ask('魚を増やして', plan);
    expect(count(r.plan!, fish)).toBeGreaterThan(count(plan, fish));
    expect(r.reply).toMatch(/魚の料理/);
    for (const date of r.changed) {
      const m = r.plan!.meals.find((x) => x.date === date)!;
      expect(r.reply).toContain(findDish(base.s, catalog, m.dishIds[0])!.name.replace(/[（(].*[）)]$/, ''));
    }
  });

  it('もっと安く：食費が下がる。返事の額は、前とあとの食費', () => {
    const r = ask('もっと安く', base.plans.world);
    expect(r.plan!.cost.total).toBeLessThan(base.plans.world.cost.total);
    expect(r.reply).toMatch(/^食費を、約[\d,]+円から約[\d,]+円にしました。/);
  });

  it('野菜を増やして：野菜の量が増える', () => {
    const r = ask('野菜を増やして', base.plans.quick);
    expect(greens(r.plan!)).toBeGreaterThan(greens(base.plans.quick));
  });

  it('全部20分以内で：どの日も20分以内になる', () => {
    const r = ask('全部20分以内で', base.plans.world);
    expect(r.plan!.longest).toBeLessThanOrEqual(20);
    expect(r.reply).toContain('どの日も、20分以内で作れる料理にしました');
  });

  it('日を書けば、その日だけを替える', () => {
    const r = ask('金曜はタイ料理');
    expect(r.changed).toEqual(['2027-01-22']);
    expect(findDish(base.s, catalog, r.plan!.meals.find((m) => m.date === '2027-01-22')!.dishIds[0])!.genre).toBe('th');
    expect(r.reply).toMatch(/^金曜を、タイの料理にしました。/);
  });

  it('副菜の希望では、主菜を替えない', () => {
    for (const text of ['副菜はサラダがいい', 'ミネストローネ']) {
      const r = ask(text);
      expect(mains(r.plan!).map((d) => d.id)).toEqual(mains(base.plans.save).map((d) => d.id));
    }
  });

  it('「なし」は、少しでも使う料理をすべて外す（卵は、アレルギーの登録も案内する）', () => {
    const egg = (d: Dish) => d.ingredients.some((i) => i.ingredientId === 'egg');
    for (const plan of Object.values(base.plans)) {
      const r = ask('卵なし', plan);
      expect(dishes(r.plan ?? plan).some(egg)).toBe(false);
      expect(r.reply).toContain('「家族と設定」で登録してください');
    }
  });

  it('画面の例は、どの案でも読み取れて、できたことか、できない理由を返事する', () => {
    for (const text of ASK_EXAMPLES) {
      for (const plan of Object.values(base.plans)) {
        const r = ask(text, plan);
        expect(r.reply.length).toBeGreaterThan(5);
        expect(r.reply).not.toContain('読み取れませんでした');
      }
    }
  });
});

describe('約束をゆるめない', () => {
  it('アレルギーのある家族には、頼まれても出さず、わけを返事する', () => {
    const c = make(start([member('ママ', 'adult'), member('はると', 'child', ['shrimp', 'egg'])]));
    const plan = c.plans.quick;
    for (const text of ['えびのチリソース', 'オムライスが食べたい']) {
      const r = ask(text, plan, c);
      expect(r.plan).toBeNull();
      expect(r.reply).toMatch(/家族のアレルギーや食べられない物に当たるので、出せません/);
    }
  });

  it('予算をこえるなら替えず、あといくらあればよいかを返事する', () => {
    const roomy = make(start());
    const plan = roomy.plans.save;
    const c = { ...roomy, wish: { ...roomy.wish, budget: plan.cost.total + 20 } };
    const r = ask('牛肉を増やして', plan, c);
    if (r.plan) expect(r.plan.cost.total).toBeLessThanOrEqual(c.wish.budget);
    else expect(r.reply).toMatch(/予算/);
    const all = ask('毎日がっつり', plan, c);
    expect((all.plan ?? plan).cost.total).toBeLessThanOrEqual(c.wish.budget);
  });

  it('旬でない料理・アプリにない料理・この案にない日は、そう返事する', () => {
    expect(ask('冷やし中華が食べたい').reply).toBe('冷やし中華は、いまの季節の料理ではないので、出せません。');
    expect(ask('日曜は魚').reply).toBe('日曜は、この案にない日です。');
    expect(ask('うなぎ')).toMatchObject({ plan: null, unread: true, reply: expect.stringMatching(/^うまく読み取れませんでした。/) });
    expect(ask('日曜は魚').unread).toBe(false);
  });

  it('自分で決めた日は、日を書かれても替えない', () => {
    const s = structuredClone(start());
    const wed = s.meals.find((m) => m.date === '2027-01-20')!;
    Object.assign(wed, { dishIds: [catalog.dishes.find((d) => d.name === '鮭の塩焼き')!.id], kind: 'normal', changedBy: 'user' });
    const c = make(s);
    const r = ask('水曜はカレー', c.plans.save, c);
    expect(r.plan).toBeNull();
    expect(r.reply).toBe('水曜は、自分で決めた日なので、そのままです。');
  });
});

describe('続けて書く', () => {
  it('前の希望を覚えていて、次に直すときも、なるべく合わせる', () => {
    const fried = (d: Dish) => d.tags.includes('揚げ物');
    const first = ask('揚げ物なし', base.plans.save);
    const plan = first.plan ?? { ...base.plans.save, asks: ['揚げ物なし'] };
    expect(plan.asks).toEqual(['揚げ物なし']);
    const second = ask('がっつり食べたい', plan);
    expect(second.plan!.asks).toEqual(['揚げ物なし', 'がっつり食べたい']);
    expect(dishes(second.plan!).some(fried)).toBe(false);
  });

  it('同じことを書き直したら、あとに書いたほうにする', () => {
    const more = ask('魚を増やして').plan!;
    const less = ask('やっぱり魚はなし', more).plan!;
    expect(dishes(less).some((d) => d.protein === 'fish')).toBe(false);
  });

  it('覚えておくのは、新しい5つまで', () => {
    let plan = base.plans.world;
    for (const text of ['魚を増やして', 'もっと安く', '野菜を増やして', 'もっとさっぱり', '金曜はカレー', '月曜は鍋', '火曜は麺']) plan = ask(text, plan).plan ?? plan;
    expect(plan.asks.length).toBeLessThanOrEqual(5);
  });

  it('もうかなっている希望では、案を変えずに、そう返事する', () => {
    const once = ask('金曜はカレー').plan!;
    const r = ask('金曜はカレー', once);
    expect(r.plan).toBeNull();
    expect(r.reply).toBe('カレーは、もう金曜に入っています。');
  });

  it('別の案・別の料理・元に戻して', () => {
    const all = ask('別の案がいい');
    expect(all.plan!.title).toBe(base.plans.save.title);
    expect(all.changed.length).toBeGreaterThanOrEqual(3);
    const one = ask('水曜は別の料理に');
    expect(one.changed).toEqual(['2027-01-20']);
    const undo = ask('元に戻して');
    expect(undo).toEqual({ plan: null, reply: '', changed: [], undo: true, unread: false });
  });

  it('自分で替えた日は、なるべくそのままにする', () => {
    const curry = catalog.dishes.find((d) => d.name === 'カレーライス')!;
    const plan = swapOsusumeDay(base.s, catalog, base.wish, base.plans.save, MON, [curry.id]);
    const r = ask('魚を増やして', plan);
    expect(r.changed).not.toContain(MON);
  });

  it('ここでできないことは、どこでできるかを返事する', () => {
    expect(ask('カロリー控えめで').reply).toMatch(/「家族と設定」でその人の目的/);
    expect(ask('予算を1万円にして').reply).toMatch(/「変える」/);
    expect(ask('金曜は外食').reply).toMatch(/トーク/);
    expect(ask('朝ごはんも作って').reply).toMatch(/「食事」/);
    expect(ask('もう一品ほしい').reply).toMatch(/「副菜の方針」/);
    expect(ask('これでいい').reply).toMatch(/「この1週間に決める」/);
  });
});
