// 「国をえらぶ」（国の料理の日）と料理パスポートを、本物のマスタで確かめる。
// - 7か国それぞれで、近所のスーパーで買える料理だけで、1週間分を組める。
// - 週に1日・2日・1週間ぜんぶの、選んだとおりの数だけ入る。安全・旬・間隔・買い物の受け入れ条件は、いつもどおり守る。
// - 使っていない世帯（前からの記録・LINE）の献立は、変わらない。
import type { AppState, CountryId, OnboardingInput, WorldSettings } from '../engine/index';
import {
  COUNTRIES,
  COUNTRY_LABEL,
  addDays,
  advanceDay,
  alternativesFor,
  applyAction,
  countryDishes,
  createInitialState,
  dishAccess,
  findDish,
  handleUserText,
  nextStamp,
  passportOf,
  planDishDate,
  weekStartOf,
} from '../engine/index';
import { DEMO_ONBOARDING, defaultCatalog as catalog } from '../data/index';
import { dailyViolations, weekMeals } from './invariants';

const MON = '2026-11-09';

/** 除外のない家族（デモの家族から、アレルギーと苦手を外したもの）。 */
const NO_LIMITS: OnboardingInput = {
  ...DEMO_ONBOARDING,
  members: DEMO_ONBOARDING.members.map((m) => ({ ...m, exclusions: [] })),
};

/** 「国をえらぶ」を決めて、今週を組み直す（画面の［この国で献立を組む］と同じ）。 */
function withWorld(input: OnboardingInput, world: WorldSettings, settings: Partial<AppState['household']['settings']> = {}): AppState {
  const s = createInitialState(input, catalog, MON);
  const next: AppState = { ...s, household: { ...s.household, settings: { ...s.household.settings, ...settings, world } } };
  return applyAction(next, catalog, { type: 'regenerate_week', weekStart: MON }).state;
}

/** 今日から days 日、毎日作りながら進める。どの日の state も返す。 */
function cookThrough(start: AppState, days: number): AppState[] {
  let s = start;
  const out = [s];
  for (let i = 0; i < days; i++) {
    if (s.meals.some((m) => m.date === s.today && m.status === 'planned')) s = applyAction(s, catalog, { type: 'cooked', date: s.today }).state;
    s = advanceDay(s, catalog).state;
    out.push(s);
  }
  return out;
}

const genreOf = (s: AppState, id: string | undefined) => (id ? findDish(s, catalog, id)?.genre : undefined);

describe('国をえらぶ：1つの国だけで、1週間分を組める', () => {
  for (const country of COUNTRIES) {
    it(`${COUNTRY_LABEL[country]}：7日とも${COUNTRY_LABEL[country]}の主菜で、材料は近所のスーパーで買える`, () => {
      const s = withWorld(NO_LIMITS, { countries: [country], days: 7, access: 'near' }, { dinnerWeekdays: [0, 1, 2, 3, 4, 5, 6], rakuPerWeek: 0 });
      const meals = weekMeals(s, MON);
      expect(meals).toHaveLength(7);
      const mains = meals.map((m) => findDish(s, catalog, m.dishIds[0])!);
      expect(mains.map((d) => d.genre)).toEqual(Array(7).fill(country));
      expect(meals.every((m) => m.country === country)).toBe(true);
      expect(new Set(mains.map((d) => d.id)).size).toBe(7);
      for (const m of meals) {
        for (const id of m.dishIds) expect(dishAccess(s.household, catalog, findDish(s, catalog, id)!), id).toBe('near');
      }
      expect(dailyViolations(s, catalog)).toEqual([]);
    });
  }
});

describe('国をえらぶ：何日入れるか', () => {
  const countryDays = (states: AppState[]): Map<string, { date: string; country: CountryId }[]> => {
    const last = new Map<string, { date: string; country: CountryId }>();
    for (const s of states) for (const m of s.meals) if (m.date <= s.today && m.country) last.set(m.date, { date: m.date, country: m.country });
    const out = new Map<string, { date: string; country: CountryId }[]>();
    for (const x of last.values()) out.set(weekStartOf(x.date), [...(out.get(weekStartOf(x.date)) ?? []), x]);
    return out;
  };

  for (const days of [1, 2] as const) {
    it(`週に${days}日：どの週も、選んだ国の料理の日はちょうど${days}日（6週間）`, () => {
      const states = cookThrough(withWorld(NO_LIMITS, { countries: ['th', 'mx', 'in'], days, access: 'near' }), 41);
      const weeks = countryDays(states);
      expect(weeks.size).toBe(6);
      for (const [week, xs] of weeks) {
        expect(xs, week).toHaveLength(days);
        for (const x of xs) expect(['th', 'mx', 'in']).toContain(x.country);
      }
      // 選んだ国を、週ごとに順番に回す：6週間で、どの国も出る
      expect(new Set([...weeks.values()].flat().map((x) => x.country))).toEqual(new Set(['th', 'mx', 'in']));
      expect(states.flatMap((s) => dailyViolations(s, catalog))).toEqual([]);
    });
  }

  it('おまかせ・週に1日：5週間で、まだ作っていない国を5つめぐる', () => {
    const states = cookThrough(withWorld(NO_LIMITS, { countries: [], days: 1, access: 'near' }), 34);
    const seen = [...countryDays(states).values()].flat().map((x) => x.country);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it('1週間ぜんぶでも、ラク日はそのまま残す', () => {
    const s = withWorld(NO_LIMITS, { countries: ['it'], days: 7, access: 'near' });
    const meals = weekMeals(s, MON);
    expect(meals.filter((m) => m.kind === 'raku')).toHaveLength(1);
    expect(meals.filter((m) => m.kind === 'normal').every((m) => m.country === 'it')).toBe(true);
  });

  it('卵アレルギーの家族でも、受け入れ条件を守る。出せる料理が足りない日は、いつもの料理にする', () => {
    for (const world of [
      { countries: ['th'], days: 7, access: 'near' },
      { countries: [], days: 7, access: 'large' },
      { countries: ['kr', 'vn'], days: 2, access: 'near' },
    ] as WorldSettings[]) {
      const states = cookThrough(withWorld(DEMO_ONBOARDING, world), 27);
      expect(states.flatMap((s) => dailyViolations(s, catalog).map((v) => `${s.today} ${v}`))).toEqual([]);
    }
    const thai = withWorld(DEMO_ONBOARDING, { countries: ['th'], days: 7, access: 'near' });
    const kinds = weekMeals(thai, MON).filter((m) => m.kind === 'normal').map((m) => m.country ?? 'usual');
    expect(kinds).toContain('th');
    expect(kinds).toContain('usual');
  });

  it('「辛くないものだけ」の家族には、国の料理の日にも辛い料理を出さない。大きめの店の材料は、選んだときだけ', () => {
    const mild: OnboardingInput = { ...NO_LIMITS, extras: { ...NO_LIMITS.extras, spice: 'mild' } };
    const seen = (states: AppState[]) => {
      const ids = new Set(states.flatMap((s) => s.meals.flatMap((m) => m.dishIds)));
      return [...ids].filter((id) => !DEMO_ONBOARDING.favoriteDishIds.includes(id)).map((id) => findDish(states[0], catalog, id)!);
    };
    const nearStates = cookThrough(withWorld(mild, { countries: [], days: 7, access: 'near' }), 27);
    const near = seen(nearStates);
    expect(near.length).toBeGreaterThan(10);
    expect(near.filter((d) => d.spicy).map((d) => d.name)).toEqual([]);
    expect(near.filter((d) => dishAccess(nearStates[0].household, catalog, d) !== 'near').map((d) => d.name)).toEqual([]);
    const large = seen(cookThrough(withWorld(NO_LIMITS, { countries: ['mx'], days: 7, access: 'large' }), 27));
    expect(large.some((d) => d.id === 'tacos')).toBe(true);
  });

  it('組み直したときの返事に、国の料理の日を書く。設定をやめると、国の料理の日はなくなる', () => {
    const s = withWorld(NO_LIMITS, { countries: ['vn'], days: 1, access: 'near' });
    const day = s.meals.find((m) => m.country)!;
    expect(s.chat.at(-1)!.text).toMatch(/国の料理の日は、11\/\d+\(.\)のベトナムです。/);
    expect(day.reasons[0]).toBe('ベトナム料理の日');
    const { world: _off, ...rest } = s.household.settings;
    const stopped = applyAction({ ...s, household: { ...s.household, settings: rest } }, catalog, { type: 'regenerate_week', weekStart: MON }).state;
    expect(stopped.meals.some((m) => m.country)).toBe(false);
    expect(stopped.chat.at(-1)!.text).not.toContain('国の料理');
  });
});

describe('国の料理の日を、替える・移す', () => {
  const base = withWorld(NO_LIMITS, { countries: ['in'], days: 1, access: 'near' });
  const day = base.meals.find((m) => m.country)!;

  it('「別のに」の候補は、同じ国の料理から出す。選んでも、国の料理の日のまま', () => {
    const options = alternativesFor(base, catalog, day.date, 2);
    expect(options.map((o) => genreOf(base, o[0]))).toEqual(['in', 'in']);
    const after = applyAction(base, catalog, { type: 'choose_alternative', date: day.date, dishIds: options[0] }).state;
    expect(after.meals.find((m) => m.date === day.date)?.country).toBe('in');
  });

  it('今日は無理で、あとのラク日に移しても、国の料理の日のまま', () => {
    // 国の料理の日が今日で、あとにラク日がある週にする
    let s = withWorld(NO_LIMITS, { countries: ['in'], days: 7, access: 'near' });
    const raku = s.meals.find((m) => m.kind === 'raku')!;
    expect(raku.date > s.today).toBe(true);
    s = applyAction(s, catalog, { type: 'today_impossible', date: s.today }).state;
    const moved = s.meals.find((m) => m.date === raku.date)!;
    expect(moved.kind).toBe('normal');
    expect(moved.country).toBe('in');
    expect(s.meals.find((m) => m.date === s.today)?.country).toBeUndefined();
  });
});

describe('料理パスポート', () => {
  it('作った国の料理の主菜で、スタンプを押す。ラク日の料理では押さない', () => {
    const states = cookThrough(withWorld(NO_LIMITS, { countries: ['th'], days: 1, access: 'near' }), 6);
    const s = states.at(-1)!;
    const { stamps, missing } = passportOf(s, catalog);
    const thai = stamps.find((x) => x.country === 'th')!;
    const day = s.meals.find((m) => m.country === 'th')!;
    expect(thai).toMatchObject({ first: day.date, last: day.date, count: 1, dishIds: [day.dishIds[0]] });
    expect(missing).not.toContain('th');
    expect([...stamps.map((x) => x.country), ...missing].sort()).toEqual([...COUNTRIES].sort());
    // ラク日の中華（豚こまともやしのレンジ蒸し）だけの記録では、中国のスタンプは押さない
    const raku = catalog.dishes.find((d) => d.role === 'raku' && d.genre === 'chu')!;
    const only: AppState = { ...s, history: [{ date: MON, dishIds: [raku.id], status: 'cooked', reactions: [] }] };
    expect(passportOf(only, catalog).stamps).toEqual([]);
  });

  it('「つぎは」：まだスタンプのない国の料理が献立にあればその日。なければ、すすめる料理と、入れる日', () => {
    const planned = withWorld(NO_LIMITS, { countries: ['mx'], days: 1, access: 'near' });
    const mxDay = planned.meals.find((m) => m.country === 'mx')!;
    expect(nextStamp(planned, catalog)).toMatchObject({ country: 'mx', date: mxDay.date });

    const plain = createInitialState(NO_LIMITS, catalog, MON);
    const next = nextStamp({ ...plain, meals: plain.meals.filter((m) => genreOf(plain, m.dishIds[0]) !== 'chu') }, catalog)!;
    expect(next.date).toBeUndefined();
    expect(next.dish.genre).toBe(next.country);
  });

  it('［献立に入れる］：明日からの合う日に入れて、買い物リストも直す。もう入っていれば、その日を伝える', () => {
    const s = createInitialState(DEMO_ONBOARDING, catalog, MON);
    const date = planDishDate(s, catalog, 'swordfish_nampla')!;
    expect(date > MON).toBe(true);
    const r = applyAction(s, catalog, { type: 'plan_dish', dishId: 'swordfish_nampla' });
    const meal = r.state.meals.find((m) => m.date === date)!;
    expect(meal.dishIds[0]).toBe('swordfish_nampla');
    expect(meal.changedBy).toBe('user');
    expect(meal.reasons).toEqual(expect.arrayContaining(['タイ料理の日']));
    expect(r.state.shopping.flatMap((l) => l.items.map((i) => i.ingredientId))).toContain('swordfish');
    expect(dailyViolations(r.state, catalog)).toEqual([]);
    const again = applyAction(r.state, catalog, { type: 'plan_dish', dishId: 'swordfish_nampla' });
    expect(again.replies.at(-1)?.text).toContain('もうめかじきのナンプラー焼き（タイ風）の予定です');
    expect(again.state.meals).toEqual(r.state.meals);
  });

  it('［献立に入れる］：家族に出せない料理は入れず、わけを伝える', () => {
    const s = createInitialState(DEMO_ONBOARDING, catalog, MON);
    expect(planDishDate(s, catalog, 'egg_masala')).toBeNull();
    const r = applyAction(s, catalog, { type: 'plan_dish', dishId: 'egg_masala' });
    expect(r.state.meals).toEqual(s.meals);
    expect(r.replies.at(-1)?.text).toContain('卵');
  });
});

describe('国ごとの料理', () => {
  it('今の家族に出せる主菜だけを返す（買うお店を広げると、増えることがある）', () => {
    const s = createInitialState(NO_LIMITS, catalog, MON);
    for (const c of COUNTRIES) {
      const near = countryDishes(s, catalog, c);
      expect(near.length, COUNTRY_LABEL[c]).toBeGreaterThanOrEqual(7);
      expect(near.every((d) => d.role === 'main' && d.genre === c)).toBe(true);
      expect(countryDishes(s, catalog, c, { access: 'large' }).length).toBeGreaterThanOrEqual(near.length);
    }
    const egg = createInitialState(DEMO_ONBOARDING, catalog, MON);
    for (const c of COUNTRIES) {
      for (const d of countryDishes(egg, catalog, c)) {
        expect(d.ingredients.some((i) => catalog.ingredientById.get(i.ingredientId)!.allergens.includes('egg')), d.name).toBe(false);
      }
    }
  });
});

describe('書き込みで頼む', () => {
  it('ふだん「出さない」にしている国でも、「タイ料理がいい」と頼めば出す。「エスニックがいい」はタイ・ベトナム・インドもふくむ', () => {
    const s = createInitialState(NO_LIMITS, catalog, MON);
    const thai = handleUserText(s, catalog, '明日はタイ料理がいい').state.proposals.at(-1)!;
    expect(thai.date).toBe(addDays(MON, 1));
    expect(genreOf(s, thai.toDishIds[0])).toBe('th');
    const ethnic = handleUserText(s, catalog, '明日はエスニックがいい').state.proposals.at(-1)!;
    expect(['th', 'vn', 'in', 'eth']).toContain(genreOf(s, ethnic.toDishIds[0]));
  });

  it('「食べたい料理がある」「冷たい料理がいい」を、タイ料理の希望と取り違えない', () => {
    const s = createInitialState(NO_LIMITS, catalog, MON);
    for (const text of ['食べたい料理がある', '作りたい料理がある', '明日は冷たい料理がいい']) {
      expect(handleUserText(s, catalog, text).state.proposals, text).toEqual([]);
    }
  });

  it('作り方を聞くと、その料理の日の献立を見せる。献立になければ、頼み方を伝える（AI が読んだときも同じ）', () => {
    const s = createInitialState(DEMO_ONBOARDING, catalog, MON);
    const day = (id: string) => s.meals.find((m) => m.dishIds.includes(id))?.date;
    expect(day('keema_curry')).toBeTruthy();
    expect(day('mabo_tofu')).toBeUndefined();
    const ask = (text: string, parsed?: Parameters<typeof handleUserText>[3]) => handleUserText(s, catalog, text, parsed);

    expect(ask('今日の作り方').replies.at(-1)?.card).toEqual({ kind: 'meal', date: MON });
    // 「カレー」は、カレーライスのほかに、名前に「カレー」のある料理も探す
    for (const parsed of [undefined, [{ type: 'show_today' as const }], [{ type: 'show_today' as const, dishId: 'curry_rice' }]]) {
      expect(ask('カレーの作り方', parsed).replies.at(-1)?.card).toEqual({ kind: 'meal', date: day('keema_curry') });
    }
    for (const parsed of [undefined, [{ type: 'show_today' as const, dishId: 'mabo_tofu' }], [{ type: 'show_today' as const, dishId: 'no_such_dish' }]]) {
      const r = ask('麻婆豆腐の作り方', parsed);
      expect(r.replies.at(-1)?.text).toBe('麻婆豆腐は、この先の献立には入っていません。作るなら「麻婆豆腐が食べたい」と送ってください。');
      expect(r.state.meals).toEqual(s.meals);
    }
  });

  it('「料理パスポート」「世界の料理」と書くと、作った国と、国を選ぶ所を答える（今日の献立は変えない）', () => {
    const s = createInitialState(NO_LIMITS, catalog, MON);
    const first = handleUserText(s, catalog, '料理パスポート');
    expect(first.state.meals).toEqual(s.meals);
    expect(first.replies.at(-1)?.text).toContain('スタンプは、まだありません');
    expect(first.replies.at(-1)?.text).toContain('「家族と設定」で選べます');
    const cook = (date: string, dishId: string) => ({ date, dishIds: [dishId], status: 'cooked' as const, reactions: [] });
    const some: AppState = { ...s, history: [cook('2026-11-02', 'mabo_tofu'), cook('2026-11-03', 'butter_chicken_curry')] };
    expect(handleUserText(some, catalog, 'スタンプ見せて').replies.at(-1)?.text).toContain('中国・インドの2か国です。あと5か国で、世界一周です。');
    // AI が何も読み取れなくても、同じ返事
    expect(handleUserText(some, catalog, '世界の料理', []).replies.at(-1)?.text).toContain('中国・インドの2か国です');
  });
});

describe('買い物リストの、お店のメモ', () => {
  it('近所のスーパーにはないことがある物に「大きめの店で」と書く。近所で買える物には書かない', () => {
    const s = withWorld(NO_LIMITS, { countries: ['th'], days: 7, access: 'large' });
    const planned = applyAction(s, catalog, { type: 'plan_dish', dishId: 'green_curry' }).state;
    const items = planned.shopping.flatMap((l) => l.items);
    const large = items.filter((i) => catalog.ingredientById.get(i.ingredientId)?.access === 'large');
    expect(large.map((i) => i.name)).toEqual(expect.arrayContaining(['ココナッツミルク', 'グリーンカレーペースト']));
    for (const i of items) {
      expect(i.notes.includes('大きめの店で'), i.name).toBe(large.includes(i));
    }
  });
});
