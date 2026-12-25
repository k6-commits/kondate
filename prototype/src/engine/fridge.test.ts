// 「いまある物で作る」：家にある食材から、作れる料理・あと1品で作れる料理を出し、その日の夕食に決める（DESIGN.md 3-21）。
import { describe, expect, it } from 'vitest';
import { defaultCatalog, DEMO_ONBOARDING } from '../data';
import type { AppState, Catalog, Dish, DishIngredient, FridgePick, InventoryItem, StockLevel, Weekday } from './index';
import {
  addDays,
  advanceDay,
  applyAction,
  buildShoppingLists,
  checkDishSafety,
  createInitialState,
  decideFridge,
  diffDays,
  fridgeDays,
  fridgeDishes,
  fridgeFoods,
  fridgeMeal,
  handleUserText,
  mealSwapSentences,
  putBackText,
  recipesOfMeal,
  renderCardText,
  savedText,
  whyNoCard,
} from './index';
import { everyoneOut, ingredientsOf, mealDishes } from './context';
import { rebuildMeal } from './planner';
import { createRng } from './rng';
import { isAllowed } from './safety';
import { DISHES, INGREDIENTS, MONDAY, catalog as plain, demoInput, makeCatalog } from './__fixtures__/catalog';
import { deepFreeze } from './__fixtures__/helpers';

const TUE = '2026-11-10';
const WED = '2026-11-11';
const THU = '2026-11-12';
const SAT = '2026-11-14';
const SUN = '2026-11-15';

/** 小さなマスタに、「なくても作れる」しるしと代わりの食材を付ける。 */
const MARKS: Record<string, Record<string, Pick<DishIngredient, 'optional' | 'instead'>>> = {
  shogayaki: { pork_loin: { instead: [{ ingredientId: 'pork_koma', amount: 90 }] } },
  mapo_tofu: { green_onion: { optional: true }, ground_pork: { instead: [{ ingredientId: 'ground_mix', amount: 50 }] } },
  miso_tofu_wakame: { tofu: { instead: [{ ingredientId: 'egg', amount: 0.5 }, { ingredientId: 'aburaage', amount: 0.25 }] } },
  salmon_foil: { shimeji: { optional: true } },
};
const marked: Dish[] = DISHES.map((d) => ({
  ...d,
  ingredients: d.ingredients.map((di) => ({ ...di, ...MARKS[d.id]?.[di.ingredientId] })),
}));
const catalog = makeCatalog(marked);

const pick = (ingredientId: string, level: StockLevel = 'plenty'): FridgePick => ({ ingredientId, level });
const picksOf = (...ids: string[]): FridgePick[] => ids.map((id) => pick(id));
const stock = (ingredientId: string, acquiredOn = MONDAY, level: StockLevel = 'plenty'): InventoryItem => ({ ingredientId, level, acquiredOn, frozen: false });
const on = (s: AppState, date: string) => s.meals.find((m) => m.date === date);
const textOf = (r: { replies: { text: string }[] }) => r.replies.map((m) => m.text).join('\n');
/** その日の分として、これから買う物。 */
const toBuy = (s: AppState, date: string) =>
  s.shopping.filter((l) => l.date >= s.today).flatMap((l) => l.items.filter((i) => !i.checked && i.forDates.includes(date)).map((i) => i.ingredientId));

/** 決めた献立の状態（献立の曜日は月〜金。食べるのは大人2・小学生1・幼児1で、大人3.2人分）。 */
function plan(days: Record<string, string[]>, inventory: InventoryItem[] = [], cat: Catalog = catalog, shoppingWeekdays: Weekday[] = [0, 3]): AppState {
  const s = structuredClone(createInitialState(demoInput({ shoppingWeekdays }), cat, MONDAY));
  s.meals = [];
  s.shopping = [];
  s.inventory = inventory;
  for (const [date, ids] of Object.entries(days)) s.meals.push(rebuildMeal(s, cat, date, ids, {}));
  s.shopping = buildShoppingLists(s, cat);
  return deepFreeze(s);
}

const WEEK = { [MONDAY]: ['buri_teri', 'moyashi_namul'], [TUE]: ['gyudon', 'komatsuna_ohitashi'], [WED]: ['salmon_foil', 'daikon_salad'] };

describe('夕食を決められる日', () => {
  it('今日と、これからの献立の日。もう作った日・みんな外で食べる日は出さない', () => {
    const s = plan(WEEK);
    expect(fridgeDays(s)).toEqual([MONDAY, TUE, WED]);
    const cooked = applyAction(s, catalog, { type: 'cooked', date: MONDAY }).state;
    expect(fridgeDays(cooked)).toEqual([TUE, WED]);
    const out = handleUserText(s, catalog, '明日はみんないらない').state;
    expect(everyoneOut(out.household, on(out, TUE)!)).toBe(true);
    expect(fridgeDays(out)).toEqual([MONDAY, WED]);
  });

  it('献立の曜日でない日は、今日と明日だけ。献立の曜日なのに、まだ献立がない日は出さない', () => {
    const s = plan(WEEK);
    expect(fridgeDays({ ...s, today: SAT })).toEqual([SAT, SUN]);
    expect(fridgeDays({ ...s, today: '2026-11-13', meals: s.meals.filter((m) => m.date > SUN) })).toEqual([SAT]);
  });
});

describe('選ぶ食材', () => {
  it('売り場ごとに、今の家族に出せる料理で使う食材だけを並べる', () => {
    const groups = fridgeFoods(plan({}), catalog, MONDAY);
    expect(groups.map((g) => g.label)).toEqual(['肉・魚', '卵・豆腐・乳製品', '野菜・きのこ', 'めん・缶詰・冷凍食品']);
    const all = groups.flatMap((g) => g.foods);
    expect(all.every((f) => f.level === null && f.dishes > 0)).toBe(true);
    // 小学生が卵アレルギーなので、卵を使う料理は出せない。調味料は、家にあるものとして数えるので並べない。
    expect(all.map((f) => f.id)).not.toContain('egg');
    expect(all.map((f) => f.id)).not.toContain('soy_sauce');
    expect(all.map((f) => f.id)).toContain('tofu');
  });

  it('前の買い物の物は、はじめから選んでおく。日持ちの短い物から並べ、使う日も添える', () => {
    const s = plan({ [WED]: ['mapo_tofu'] }, [stock('onion'), stock('tofu'), stock('green_onion', MONDAY, 'some')]);
    const [first] = fridgeFoods(s, catalog, MONDAY);
    expect(first.key).toBe('stock');
    expect(first.foods.map((f) => [f.id, f.level, f.usedOn])).toEqual([
      ['tofu', 'plenty', [WED]],
      ['green_onion', 'some', [WED]],
      ['onion', 'plenty', []],
    ]);
  });

  it('日持ちを過ぎた物は、選ばずに聞く。ずっと前の物は、ふつうの並びに戻す', () => {
    const s = plan({}, [stock('tofu', '2026-11-04'), stock('pork_koma', '2026-10-30'), stock('cabbage', '2026-11-05')]);
    const groups = fridgeFoods(s, catalog, MONDAY);
    expect(groups[0].foods.map((f) => [f.id, f.level, f.record?.old])).toEqual([['cabbage', 'plenty', false], ['tofu', null, true]]);
    expect(groups.find((g) => g.key === 'meat')!.foods.map((f) => f.id)).toContain('pork_koma');
  });

  it('作ったか聞いていない夕食で使ったはずの物は、残りの見当で入れておく', () => {
    // キャベツは500gのうち160g（半分以上残る→少し）、玉ねぎは3個のうち1.6個（残りは半分より少ない→選ばない）。大根は使っていない。
    const s0 = plan({ [MONDAY]: ['gyudon', 'cabbage_shiomomi'] }, [stock('cabbage'), stock('onion'), stock('daikon')]);
    const s = advanceDay(s0, catalog).state;
    expect(on(s, MONDAY)!.status).toBe('unconfirmed');
    const level = Object.fromEntries(fridgeFoods(s, catalog, TUE)[0].foods.map((f) => [f.id, f.level]));
    expect(level).toEqual({ daikon: 'plenty', cabbage: 'some', onion: null });
  });

  it('「切れた」と聞いた調味料と、前の買い物リストでチェックのない物も出す', () => {
    const s0 = plan({ [MONDAY]: ['buri_teri'], [TUE]: ['salmon_foil'] }, [stock('soy_sauce', MONDAY, 'none')]);
    const s = { ...s0, today: TUE };
    const [first] = fridgeFoods(s, catalog, TUE);
    expect(first.foods.map((f) => [f.id, f.level, !!f.ranOut])).toEqual([
      ['onion', null, false],
      ['shimeji', null, false],
      ['salmon', null, false],
      ['soy_sauce', null, true],
    ]);
  });
});

describe('作れる料理', () => {
  const none = plan({});
  const ids = (s: AppState, picks: FridgePick[], date = MONDAY) => {
    const r = fridgeDishes(s, catalog, date, picks);
    return { ready: r.ready.map((d) => d.dishId), oneMore: Object.fromEntries(r.oneMore.map((d) => [d.dishId, d.buy!.ingredientId])) };
  };

  it('家にある物だけで作れる料理と、あと1品買えば作れる料理に分ける（調味料と米は、家にあるものとして数える）', () => {
    const r = ids(none, picksOf('tofu', 'onion'));
    expect(r.ready).toEqual(['tofu_steak']);
    expect(r.oneMore).toMatchObject({ gyudon: 'beef_koma', buri_teri: 'buri', mapo_tofu: 'ground_pork' });
    // 肉じゃがは、牛こま・じゃがいも・にんじんの3つが足りない。
    expect(Object.keys(r.oneMore)).not.toContain('nikujaga');
    // 卵アレルギーの家族には、卵を買えば作れる料理を出さない。
    expect(Object.values(r.oneMore)).not.toContain('egg');
  });

  it('「少しだけ」は1パックの半分まで。足りない分を買う量にする', () => {
    const r = fridgeDishes(none, catalog, MONDAY, [pick('tofu', 'some')]);
    expect(r.ready.map((d) => d.dishId)).not.toContain('tofu_steak');
    // 1.6丁いるうち0.5丁は家にあるので、1.1丁→2丁。
    expect(r.oneMore.find((d) => d.dishId === 'tofu_steak')!.buy).toMatchObject({ name: '豆腐', quantity: '1丁×2' });
  });

  it('足りない材料は、代わりの食材、なしで作る、買う、の順に考える', () => {
    const r = fridgeDishes(none, catalog, MONDAY, picksOf('pork_koma', 'onion', 'tofu', 'ground_mix'));
    expect(r.ready.find((d) => d.dishId === 'shogayaki')).toMatchObject({
      swaps: [{ dishId: 'shogayaki', from: 'pork_loin', to: { ingredientId: 'pork_koma', amount: 90 } }],
      buy: null,
    });
    expect(r.ready.find((d) => d.dishId === 'mapo_tofu')!.swaps).toEqual([
      { dishId: 'mapo_tofu', from: 'ground_pork', to: { ingredientId: 'ground_mix', amount: 50 } },
      { dishId: 'mapo_tofu', from: 'green_onion', to: null },
    ]);
    // 代わりの食材を選んでいなければ、あと1品（もとの食材）を買う。
    expect(fridgeDishes(none, catalog, MONDAY, picksOf('onion')).oneMore.find((d) => d.dishId === 'shogayaki')!.buy!.ingredientId).toBe('pork_loin');
  });

  it('代わりの食材も、家族が食べられない物は使わない', () => {
    const s = plan({ [MONDAY]: ['buri_teri'] });
    // 味噌汁の豆腐の代わりは、卵（小学生がアレルギー）→ 油揚げの順。
    const meal = fridgeMeal(s, catalog, { date: MONDAY, dishId: 'gyudon', picks: picksOf('beef_koma', 'onion', 'egg', 'aburaage') })!;
    expect(meal.meal.swaps).toEqual([{ dishId: 'miso_tofu_wakame', from: 'tofu', to: { ingredientId: 'aburaage', amount: 0.25 } }]);
  });

  it('切れた調味料は、買う物に数える。選べば、あるものとして数える', () => {
    const s = plan({}, [stock('soy_sauce', MONDAY, 'none')]);
    const r = fridgeDishes(s, catalog, MONDAY, picksOf('tofu'));
    expect(r.oneMore.find((d) => d.dishId === 'tofu_steak')!.buy).toEqual({ ingredientId: 'soy_sauce', name: '醤油', quantity: '買い足し', yen: null });
    expect(fridgeDishes(s, catalog, MONDAY, picksOf('tofu', 'soy_sauce')).ready.map((d) => d.dishId)).toContain('tofu_steak');
  });

  it('その日の前の献立で使う分は、先に引く', () => {
    const s = plan({ [MONDAY]: ['tofu_steak'], [TUE]: ['gyudon'] });
    expect(ids(s, picksOf('tofu')).ready).toEqual(['tofu_steak']);
    // 月曜の豆腐ステーキで1回使うと「少し」になり、火曜の1.6丁には足りない。
    expect(ids(s, picksOf('tofu'), TUE)).toMatchObject({ ready: [], oneMore: { tofu_steak: 'tofu' } });
  });

  it('その日までもたない物は数えずに、名前を返す。日持ちを過ぎた物も、「ある」と言われたら今日と明日は使う', () => {
    const s = plan({ [MONDAY]: ['buri_teri'], [WED]: ['gyudon'], [THU]: ['saba_miso'] }, [stock('tofu', '2026-11-04')]);
    expect(ids(s, picksOf('tofu')).ready).toEqual(['tofu_steak']);
    const later = fridgeDishes(s, catalog, WED, picksOf('tofu', 'cabbage'));
    expect(later.ready).toEqual([]);
    expect(later.tooOld).toEqual(['豆腐']);
    // 今日買ったばかりの豆腐（日持ち3日）は、木曜まで使える。
    expect(ids(plan({ [THU]: ['saba_miso'] }), picksOf('tofu'), THU).ready).toEqual(['tofu_steak']);
  });

  it('買うと作れる料理が増える物を、増える数の多い順に並べる（惣菜を買うだけのラク日は数えない）', () => {
    const r = fridgeDishes(none, catalog, MONDAY, picksOf('onion', 'pork_koma', 'shimeji'));
    expect(r.buys[0]).toMatchObject({ ingredientId: 'chicken_thigh', name: '鶏もも肉', dishIds: ['karaage', 'teriyaki_chicken'] });
    for (const b of r.buys) expect(b.dishIds).toEqual(r.oneMore.filter((d) => d.buy!.ingredientId === b.ingredientId).map((d) => d.dishId));
    expect(r.buys.map((b) => b.dishIds.length)).toEqual(r.buys.map((b) => b.dishIds.length).sort((a, b) => b - a));
    expect(r.oneMore.map((d) => d.dishId)).not.toContain('raku_karaage');
    expect(r.oneMore.map((d) => d.dishId)).toContain('raku_pork_moyashi');
    // ラクに作れる料理は、主菜のあと。
    const roles = r.oneMore.map((d) => d.role);
    expect(roles).toEqual([...roles].sort((a, b) => Number(a === 'raku') - Number(b === 'raku')));
  });

  it('家の食材を使う料理を先に出す。うちの定番などの理由を添え、最近食べた料理・ほかの日の分を使う料理は知らせる', () => {
    const s = plan({ [WED]: ['gyudon'], [THU]: ['tofu_steak'] }, [stock('beef_koma'), stock('onion'), stock('tofu')]);
    const r = fridgeDishes(s, catalog, MONDAY, picksOf('beef_koma', 'onion', 'tofu', 'potato', 'carrot'));
    const at = (id: string) => r.ready.find((d) => d.dishId === id)!;
    expect(at('nikujaga')).toMatchObject({ reason: 'うちの定番', foods: ['beef_koma', 'potato', 'carrot', 'onion'].sort((a, b) => at('nikujaga').foods.indexOf(a) - at('nikujaga').foods.indexOf(b)) });
    expect(at('nikujaga').notices).toEqual(['11/11(水)に使う牛こま切れ肉を、先に使います', '11/11(水)に使う玉ねぎを、先に使います']);
    expect(at('gyudon').notices[0]).toBe('11/11(水)の献立にも入っています');
    expect(r.ready[0].dishId).toBe('nikujaga');
  });
});

describe('その日の夕食に決める', () => {
  it('献立が入れ替わり、選んだ物が在庫に入り、その日の買い物はなくなる', () => {
    const s = plan(WEEK);
    expect(toBuy(s, MONDAY).sort()).toEqual(['bean_sprouts', 'buri']);
    const r = decideFridge(s, catalog, { date: MONDAY, dishId: 'tofu_steak', picks: [pick('tofu'), pick('cabbage'), pick('carrot', 'some')] });
    expect(r.ok).toBe(true);
    const meal = on(r.state, MONDAY)!;
    expect(meal).toMatchObject({ dishIds: ['tofu_steak', 'cabbage_shiomomi'], status: 'planned', changedBy: 'user', kind: 'normal' });
    expect(meal.reasons[0]).toBe('家にある物だけで作れる');
    expect(toBuy(r.state, MONDAY)).toEqual([]);
    expect(r.state.inventory).toEqual([
      { ingredientId: 'tofu', level: 'plenty', acquiredOn: MONDAY, frozen: false },
      { ingredientId: 'cabbage', level: 'plenty', acquiredOn: MONDAY, frozen: false },
      { ingredientId: 'carrot', level: 'some', acquiredOn: MONDAY, frozen: false },
    ]);
    // ほかの日の献立と買い物は、そのまま。
    expect(r.state.meals.filter((m) => m.date !== MONDAY)).toEqual(s.meals.filter((m) => m.date !== MONDAY));
    expect(toBuy(r.state, TUE)).toEqual(toBuy(s, TUE));
    // トークには、選んだことと、どう変わったかを残す。
    expect(r.state.chat.at(-2)).toMatchObject({ from: 'user', text: 'いまある物で「豆腐ステーキ」にする' });
    expect(textOf(r)).toBe('今日の夕食は、豆腐ステーキ／キャベツの塩もみにしました。\n家にある物だけで作れます。\nもやし・ぶりは、買わなくてよくなりました。');
    expect(r.replies.at(-1)!.card).toEqual({ kind: 'meal', date: MONDAY });
  });

  it('決める前に見せる内容は、決めたあとの献立と同じ。使う量は、食べる人数分で書く', () => {
    const s = plan(WEEK);
    const choice = { date: MONDAY, dishId: 'shogayaki', picks: picksOf('pork_koma', 'onion', 'tofu') };
    const m = fridgeMeal(s, catalog, choice)!;
    expect(m.foods).toEqual([
      { id: 'pork_koma', name: '豚こま切れ肉', amount: '290g', insteadOf: '豚ロース肉' },
      { id: 'onion', name: '玉ねぎ', amount: '3/4個' },
      { id: 'tofu', name: '豆腐', amount: '1/2丁' },
    ]);
    const r = decideFridge(s, catalog, choice);
    expect(on(r.state, MONDAY)).toEqual(m.meal);
    expect(textOf(r)).toContain('豚ロース肉のかわりに、豚こま切れ肉を使います。');
  });

  it('あと1品の料理は、足りない物だけを買い物リストに入れる', () => {
    const s = plan(WEEK);
    const r = decideFridge(s, catalog, { date: MONDAY, dishId: 'mapo_tofu', picks: picksOf('tofu') });
    expect(toBuy(r.state, MONDAY)).toEqual(['ground_pork']);
    expect(on(r.state, MONDAY)!.reasons[0]).toBe('豚ひき肉を買えば、あとは家にある物で作れる');
    expect(textOf(r)).toContain('豚ひき肉を買えば、あとは家にある物で作れます。買い物リストに入れました。\n長ねぎは、なしで作ります。');
    expect(r.replies.at(-1)!.actions?.at(-1)?.label).toContain('買い物');
  });

  it('ほかの日の分を使ったら、買い物リストに入れる。前の日の買い物リストで買った物でも', () => {
    let s = plan({ [MONDAY]: ['buri_teri'], [TUE]: ['saba_miso'], [WED]: ['shogayaki'] }, [], catalog, [1]);
    for (const i of s.shopping[0].items) {
      s = applyAction(s, catalog, { type: 'check_item', shoppingDate: MONDAY, ingredientId: i.ingredientId, checked: true }).state;
    }
    s = deepFreeze(advanceDay(s, catalog).state);
    expect(toBuy(s, WED)).toEqual([]);
    const r = decideFridge(s, catalog, { date: TUE, dishId: 'shogayaki', picks: [pick('pork_loin'), pick('onion')] });
    // 玉ねぎは、1袋のうち0.8個ずつなので、2回使っても足りる。
    expect(toBuy(r.state, WED)).toEqual(['pork_loin']);
    expect(textOf(r)).toContain('豚ロース肉は、明日の分が足りないので、買い物リストに入れました。');
  });

  it('「もうない」と外した物は、使う日の買い物リストに戻る', () => {
    const s = plan({ [MONDAY]: ['buri_teri'], [WED]: ['mapo_tofu'] }, [stock('tofu'), stock('green_onion'), stock('ground_pork')]);
    const r = decideFridge(s, catalog, { date: MONDAY, dishId: 'pork_hakusai', picks: [pick('pork_koma'), pick('hakusai'), pick('green_onion', 'none')] });
    expect(r.state.inventory.find((i) => i.ingredientId === 'green_onion')!.level).toBe('none');
    expect(toBuy(r.state, WED)).toContain('green_onion');
  });

  it('材料を替えた料理は、作り方も替えた材料で出し、「作った」で替えた材料の在庫が減る', () => {
    const s = plan(WEEK);
    const r = decideFridge(s, catalog, { date: MONDAY, dishId: 'shogayaki', picks: picksOf('pork_koma', 'onion') });
    const [recipe] = recipesOfMeal(r.state, catalog, on(r.state, MONDAY)!);
    expect(recipe.ingredients.map((i) => i.ingredientId)).toContain('pork_koma');
    expect(recipe.ingredients.map((i) => i.ingredientId)).not.toContain('pork_loin');
    const cooked = applyAction(r.state, catalog, { type: 'cooked', date: MONDAY }).state;
    expect(cooked.inventory.find((i) => i.ingredientId === 'pork_koma')!.level).toBe('some');
  });

  it('決めたあとで、前の日の夕食を「作った」と聞いても、選んだ物の在庫は減らさない', () => {
    const s0 = plan({ [MONDAY]: ['gyudon'], [TUE]: ['buri_teri'] }, [stock('onion'), stock('beef_koma')]);
    const s = advanceDay(s0, catalog).state;
    const r = decideFridge(s, catalog, { date: TUE, dishId: 'shogayaki', picks: [pick('onion', 'some'), pick('pork_koma')] });
    expect(r.ok).toBe(true);
    const cooked = applyAction(r.state, catalog, { type: 'cooked', date: MONDAY }).state;
    expect(cooked.inventory.find((i) => i.ingredientId === 'onion')).toMatchObject({ level: 'some', seenOn: TUE });
    // 選ばなかった牛こまは、これまでどおり減る。
    expect(cooked.inventory.find((i) => i.ingredientId === 'beef_koma')!.level).toBe('some');
    // 決めた日の夕食を作れば、減る。
    expect(applyAction(cooked, catalog, { type: 'cooked', date: TUE }).state.inventory.find((i) => i.ingredientId === 'onion')!.level).toBe('none');
  });

  it('土曜（献立の曜日でない日）にも決められる', () => {
    const s = { ...plan(WEEK), today: SAT };
    const r = decideFridge(s, catalog, { date: SAT, dishId: 'tofu_steak', picks: picksOf('tofu') });
    expect(on(r.state, SAT)).toMatchObject({ dishIds: ['tofu_steak'], changedBy: 'user', servings: 3.2 });
    expect(textOf(r)).toContain('今日の夕食は、豆腐ステーキにしました。');
  });

  it('途中で家族や献立が変わって作れなくなった料理・日には決めない', () => {
    const s = plan(WEEK);
    for (const choice of [
      { date: THU, dishId: 'tofu_steak', picks: picksOf('tofu') },
      { date: MONDAY, dishId: 'nikujaga', picks: picksOf('onion') },
      { date: MONDAY, dishId: 'oyakodon', picks: picksOf('chicken_thigh', 'onion', 'egg') },
      { date: MONDAY, dishId: 'nothing', picks: [] },
    ]) {
      expect(fridgeMeal(s, catalog, choice)).toBeNull();
      const r = decideFridge(s, catalog, choice);
      expect(r.ok).toBe(false);
      expect(r.state.meals).toEqual(s.meals);
      expect(r.state.inventory).toEqual(s.inventory);
      expect(textOf(r)).toContain('もう一度「いまある物で作る」を開いて、選び直してください。');
    }
  });

  it('しるしのないマスタでも動く（替えずに作れる料理だけになる）', () => {
    const s = plan(WEEK, [], plain);
    const r = fridgeDishes(s, plain, MONDAY, picksOf('pork_koma', 'onion', 'tofu'));
    expect(r.ready.map((d) => d.dishId)).toEqual(['tofu_steak']);
    expect(r.ready.every((d) => d.swaps.length === 0)).toBe(true);
  });
});

describe('画面に出す言い方', () => {
  it('買い物リストに入れる物・買わなくてよくなる物：決める前（〜ます）と、決めたあと（〜ました）', () => {
    const s = plan(WEEK);
    const back = [{ name: '長ねぎ', dates: [TUE] }];
    expect(putBackText(s, back)).toBe('長ねぎは、明日の分が足りないので、買い物リストに入れました。');
    expect(putBackText(s, back, true)).toBe('長ねぎは、明日の分が足りないので、買い物リストに入れます。');
    expect(putBackText(s, [...back, { name: 'もやし', dates: [WED] }], true)).toBe('長ねぎ・もやしは、ほかの日の分が足りないので、買い物リストに入れます。');
    expect(savedText(['ぶり'])).toBe('ぶりは、買わなくてよくなりました。');
    expect(savedText(['ぶり'], true)).toBe('ぶりは、買わなくてよくなります。');
    expect([putBackText(s, [], true), savedText([], true)]).toEqual(['', '']);
  });

  it('札にない食材のわけ：食べられない家族・使う夕食がない・料理はあるがいまは出せない', () => {
    const s = plan(WEEK);
    const child = s.household.members.find((m) => m.exclusions.length > 0)!;
    const why = (id: string, state = s, cat = catalog) => whyNoCard(state, cat, state.today, id);
    expect(why('egg')).toEqual({ kind: 'cannot', who: [child.nickname], brand: false });
    // 入っているかどうかが銘柄で違う物は、そう言う
    expect(why('frozen_gyoza')).toEqual({ kind: 'cannot', who: [child.nickname], brand: true });
    expect(why('no_such_food')).toEqual({ kind: 'none' });
    // 11月のさんま・ハンバーグ（卵が入る）だけで使う合いびき肉
    expect(why('sanma')).toEqual({ kind: 'unfit', why: ['season'] });
    expect(why('ground_mix')).toEqual({ kind: 'unfit', why: ['safety'] });
    // 洋食を「出さない」にした家族の牛乳は、わけが2つ（クリーム煮は洋食、ハンバーグは卵も）
    const noYo = { ...s, household: { ...s.household, settings: { ...s.household.settings, cuisines: { yo: 'never' as const } } } };
    expect(why('milk', noYo)).toEqual({ kind: 'unfit', why: ['safety', 'taste'] });
    // 代わりにしか使わない物も、使う料理があると数える（油揚げを使う味噌汁を、出せない月だけの料理にしてみる）
    const only = makeCatalog(marked.filter((d) => !d.ingredients.some((x) => x.ingredientId === 'aburaage')).map((d) => (d.id === 'miso_tofu_wakame' ? { ...d, seasonMonths: [1] } : d)));
    expect(why('aburaage', s, only)).toEqual({ kind: 'unfit', why: ['season'] });
    // その子が家で食べない日は、卵は札に出る。使う夕食のない物は、食べられない人ではなく、料理のほうを答える
    const out = { ...s, meals: s.meals.map((m) => (m.date === s.today ? { ...m, absentMemberIds: [child.id] } : m)) };
    expect(fridgeFoods(out, catalog, out.today).flatMap((g) => g.foods).some((f) => f.id === 'egg')).toBe(true);
    const noEgg = makeCatalog(marked.filter((d) => !d.ingredients.some((x) => x.ingredientId === 'egg' || x.instead?.some((y) => y.ingredientId === 'egg'))));
    expect(why('egg', out, noEgg)).toEqual({ kind: 'none' });
    expect(why('egg', s, noEgg)).toEqual({ kind: 'cannot', who: [child.nickname], brand: false });
  });

  it('札にない食材には、かならずわけがある（どの月でも）', () => {
    for (const today of ['2026-01-13', '2026-04-14', '2026-07-14', '2026-11-10']) {
      const s = createInitialState(demoInput(), catalog, today);
      const shown = new Set(fridgeFoods(s, catalog, today).flatMap((g) => g.foods).map((f) => f.id));
      for (const ing of catalog.ingredients) {
        if (ing.pantry || shown.has(ing.id)) continue;
        const r = whyNoCard(s, catalog, today, ing.id);
        if (r.kind === 'unfit') expect(r.why.length, `${today} ${ing.name}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('その日だけ材料を替えた献立（PlannedMeal.swaps）', () => {
  /** 水曜の麻婆豆腐を、豚ひき肉のかわりに合いびき肉で、長ねぎなしで作ることにした状態。 */
  const SWAPS = [
    { dishId: 'mapo_tofu', from: 'ground_pork', to: { ingredientId: 'ground_mix', amount: 50 } },
    { dishId: 'mapo_tofu', from: 'green_onion', to: null },
  ];
  const swapped = (): AppState => {
    const s = structuredClone(plan({ [MONDAY]: ['buri_teri'], [WED]: ['saba_miso'] }));
    s.meals = [s.meals[0], rebuildMeal(s, catalog, WED, ['mapo_tofu', 'moyashi_namul'], { changedBy: 'user', swaps: SWAPS })];
    s.shopping = buildShoppingLists(s, catalog);
    return deepFreeze(s);
  };

  it('買い物リスト・冷凍と日持ちの注意は、替えた材料で出す', () => {
    const s = swapped();
    expect(toBuy(s, WED).sort()).toEqual(['bean_sprouts', 'ground_mix', 'tofu']);
  });

  it('人数が変わっても、ほかの料理を足しても、替えたことは残る。料理を替えたら消える', () => {
    const s = swapped();
    const away = handleUserText(s, catalog, '水曜はパパいらない').state;
    expect(on(away, WED)).toMatchObject({ dishIds: ['mapo_tofu', 'moyashi_namul'], swaps: SWAPS });
    expect(on(away, WED)!.servings).toBeLessThan(on(s, WED)!.servings);
    const other = applyAction(s, catalog, { type: 'choose_alternative', date: WED, dishIds: ['tofu_steak'] }).state;
    expect(on(other, WED)!.swaps).toBeUndefined();
    expect(toBuy(other, WED)).toEqual(['tofu']);
  });

  it('替えたことを、トークの返事・配信のメッセージ・LINE のカードの文でも言う。替えていない日には言わない', () => {
    const s = swapped();
    const words = '豚ひき肉のかわりに、合いびき肉を使います。';
    expect(mealSwapSentences(catalog, on(s, WED)!)).toEqual([words, '長ねぎは、なしで作ります。']);
    expect(textOf(handleUserText(s, catalog, '水曜の夕飯なに？'))).toContain(`${words}\n長ねぎは、なしで作ります。`);
    expect(renderCardText(s, catalog, { kind: 'meal', date: WED })).toContain(`材料：${words}長ねぎは、なしで作ります。`);
    expect(mealSwapSentences(catalog, on(s, MONDAY)!)).toEqual([]);
    expect(renderCardText(s, catalog, { kind: 'meal', date: MONDAY })).not.toContain('材料：');
    // 2つの材料を同じ物に替えたら、1つの文にする。ほかの料理に付いた物は数えない。
    expect(
      mealSwapSentences(catalog, {
        dishIds: ['mapo_tofu'],
        swaps: [SWAPS[0], { dishId: 'mapo_tofu', from: 'onion', to: { ingredientId: 'ground_mix', amount: 10 } }, { ...SWAPS[1], dishId: 'gyudon' }],
      }),
    ).toEqual(['豚ひき肉・玉ねぎのかわりに、合いびき肉を使います。']);
  });

  it('家族が替えた材料を食べられなくなったら、その日の献立を作り直す（もとの料理なら出せるときも）', () => {
    const s = structuredClone(swapped());
    s.household.members[0].exclusions = [{ type: 'allergen', id: 'beef' }];
    // 豚ひき肉で作る麻婆豆腐なら出せるが、この日は合いびき肉（牛）を使う。
    expect(isAllowed(checkDishSafety(catalog.dishById.get('mapo_tofu')!, s.household, catalog), s.household)).toBe(true);
    const after = applyAction(s, catalog, { type: 'regenerate_week', weekStart: MONDAY, keepSafe: true }).state;
    for (const d of mealDishes(after.household, catalog, on(after, WED)!)) {
      expect(isAllowed(checkDishSafety(d, after.household, catalog), after.household), d.name).toBe(true);
    }
  });
});

describe('実際の料理のデータで', () => {
  const real = defaultCatalog;
  const idOf = (name: string) => real.ingredients.find((i) => i.name === name)!.id;
  const EIGHT = ['卵', '牛乳', '木綿豆腐', 'キャベツ', 'にんじん', '玉ねぎ', '豚こま切れ肉', 'しめじ'].map((n) => pick(idOf(n)));

  it('仕様の例の8品：生姜焼きと豆腐ステーキがすぐ作れて、あと1品でたくさん増える', () => {
    const s = createInitialState({ ...DEMO_ONBOARDING, members: DEMO_ONBOARDING.members.map((m) => ({ ...m, exclusions: [] })) }, real, MONDAY);
    const r = fridgeDishes(s, real, MONDAY, EIGHT);
    const names = r.ready.map((d) => d.name);
    expect(names).toEqual(expect.arrayContaining(['豚の生姜焼き', '豆腐ステーキ']));
    expect(r.ready.filter((d) => d.role === 'main').length).toBeGreaterThanOrEqual(4);
    expect(r.oneMore.filter((d) => d.role === 'main').length).toBeGreaterThanOrEqual(30);
    expect(r.buys[0].dishIds.length).toBeGreaterThanOrEqual(4);
  });

  /** 日付の順に在庫を使っていき、足りないのに、買い物リストに載っていない日と食材（買い物リストの計算とは別に数える）。 */
  function uncovered(n: AppState): string[] {
    const out: string[] = [];
    const left = new Map(n.inventory.map((i) => [i.ingredientId, i.level]));
    for (const m of n.meals) {
      if (m.date < n.today || m.status !== 'planned' || everyoneOut(n.household, m)) continue;
      for (const d of mealDishes(n.household, real, m)) {
        for (const { ingredientId: id, amount } of ingredientsOf(n.household, d)) {
          const ing = real.ingredientById.get(id)!;
          if (ing.pantry || amount <= 0) continue;
          const it = n.inventory.find((i) => i.ingredientId === id);
          const fresh = !!it && (it.frozen || diffDays(m.date, it.acquiredOn) <= ing.shelfLifeDays);
          const lv = fresh ? left.get(id) : 'none';
          const listed = n.shopping.some((l) => l.items.some((i) => i.ingredientId === id && i.forDates.includes(m.date) && (l.date >= n.today || i.checked)));
          if (!listed && lv !== 'plenty' && !(lv === 'some' && amount * m.servings <= (ing.pack?.size ?? 0) / 2 + 1e-6)) out.push(`${m.date} ${ing.name}`);
          if (fresh) left.set(id, lv === 'plenty' ? 'some' : 'none');
        }
      }
    }
    return out;
  }

  it('ばらばらの状態と選び方で決めても、その日の買い物は「あと1品」だけ、ほかの日の分は足りなくならない', () => {
    let decided = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const rnd = createRng(seed);
      const one = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
      let s = createInitialState(DEMO_ONBOARDING, real, MONDAY);
      for (let day = Math.floor(rnd() * 5); day >= 0; day--) {
        for (const l of s.shopping) {
          for (const i of l.items) {
            if (l.date <= s.today && !i.checked && rnd() < 0.8) s = applyAction(s, real, { type: 'check_item', shoppingDate: l.date, ingredientId: i.ingredientId, checked: true }).state;
          }
        }
        if (day > 0) s = advanceDay(s, real).state;
      }
      const date = one(fridgeDays(s));
      const picks = fridgeFoods(s, real, date).flatMap((g) =>
        g.foods.flatMap((f): FridgePick[] => {
          const x = rnd();
          if (f.level) return [pick(f.id, x < 0.15 ? 'none' : x < 0.3 ? 'some' : f.level)];
          return x < 0.08 ? [pick(f.id, rnd() < 0.25 ? 'some' : 'plenty')] : [];
        }),
      );
      const found = fridgeDishes(deepFreeze(s), real, date, picks);
      const missing = new Set(uncovered(s));
      for (const d of [...found.ready.slice(0, 2), ...found.oneMore.slice(0, 2)]) {
        const at = `seed ${seed} ${date} ${d.name}`;
        const r = decideFridge(s, real, { date, dishId: d.dishId, picks });
        expect(r.ok, at).toBe(true);
        expect(toBuy(r.state, date).filter((id) => !real.ingredientById.get(id)!.pantry), at).toEqual(d.buy ? [d.buy.ingredientId] : []);
        expect(uncovered(r.state).filter((x) => !missing.has(x)), at).toEqual([]);
        expect(buildShoppingLists(r.state, real), at).toEqual(r.state.shopping);
        for (const x of mealDishes(r.state.household, real, on(r.state, date)!)) {
          expect(isAllowed(checkDishSafety(x, r.state.household, real), r.state.household), `${at} ${x.name}`).toBe(true);
        }
        expect(textOf(r).split('\n').length, at).toBeLessThanOrEqual(5);
        decided += 1;
      }
    }
    expect(decided).toBeGreaterThan(60);
  });
});
