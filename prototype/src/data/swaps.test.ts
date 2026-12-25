// 「いまある物で作る」のための材料のしるし（swaps.ts）と、材料を替えた・抜いたときの作り方の文。
// 全部の料理で、替え方・抜き方を1つずつ試す。文章のおいしさや手際は、ここでは分からない（人が読んで直す）。
import type { Dish, Ingredient, MealSwap } from '../engine/types';
import { createInitialState, recipeOfDish } from '../engine';
import type { CookingRecipe } from '../engine';
import { ALL_DISHES, ALL_INGREDIENTS, DEMO_ONBOARDING, OPTIONAL, RECIPES, defaultCatalog } from './index';
import { RARE_PANTRY, SAY, keepsName } from './swaps';

const byId = new Map(ALL_INGREDIENTS.map((i) => [i.id, i]));
const ing = (id: string): Ingredient => {
  const found = byId.get(id);
  if (!found) throw new Error(`unknown ingredient: ${id}`);
  return found;
};
const named = (name: string): Ingredient => {
  const found = ALL_INGREDIENTS.find((i) => i.name === name);
  if (!found) throw new Error(`unknown ingredient: ${name}`);
  return found;
};
const short = (id: string) => ing(id).name.replace(/（.*?）/g, '');

const state = createInitialState(DEMO_ONBOARDING, defaultCatalog, '2026-11-09');
const recipe = (d: Dish, swaps: MealSwap[] = []): CookingRecipe => recipeOfDish(state, defaultCatalog, d.id, swaps)!;
const lines = (r: CookingRecipe) => r.steps.flatMap((s) => [s.text, ...s.tips]);

/** 1つだけ替えた作り方の、全部（料理・もとの食材・代わりの食材・作り方）。 */
const replaced = ALL_DISHES.flatMap((d) =>
  d.ingredients.flatMap((x) => (x.instead ?? []).map((to) => ({ d, from: x.ingredientId, to, at: `${d.name} ${short(x.ingredientId)}→${short(to.ingredientId)}`, r: recipe(d, [{ dishId: d.id, from: x.ingredientId, to }]) }))),
);
/** 1つずつ抜いた作り方と、抜ける物を全部抜いた作り方。 */
const omitted = ALL_DISHES.flatMap((d) => {
  const ids = d.ingredients.filter((x) => x.optional).map((x) => x.ingredientId);
  return (ids.length > 1 ? [...ids.map((id) => [id]), ids] : ids.map((id) => [id])).map((out) => ({
    d,
    out,
    at: `${d.name} −${out.map(short).join('・')}`,
    r: recipe(d, out.map((from) => ({ dishId: d.id, from, to: null }))),
  }));
});

describe('なくても作れる物', () => {
  it('その料理の材料で、調味料ではなく、料理名にも出ていない物だけ', () => {
    const problems = Object.entries(OPTIONAL).flatMap(([dishId, ids]) => {
      const d = ALL_DISHES.find((x) => x.id === dishId);
      if (!d) return [`${dishId}: 料理がない`];
      // 調味料のほかに、残る物があること（わかめスープは、乾燥わかめが残る）。
      const foods = d.ingredients.filter((x) => ing(x.ingredientId).kind !== 'seasoning');
      return [
        ...ids.filter((id) => !d.ingredients.some((x) => x.ingredientId === id)).map((id) => `${d.name}: ${id} を使っていない`),
        ...ids.filter((id) => byId.get(id)?.pantry).map((id) => `${d.name}: ${id} は調味料`),
        ...ids.filter((id) => [ing(id).name, ...ing(id).aliases].some((w) => d.name.includes(w))).map((id) => `${d.name}: ${id} は料理名に出ている`),
        ...(foods.every((x) => ids.includes(x.ingredientId)) ? [`${d.name}: 全部なくてもよいことになっている`] : []),
      ];
    });
    expect(problems).toEqual([]);
    expect(Object.keys(OPTIONAL).length).toBeGreaterThan(90);
  });

  it('抜いた物は材料に出さず、かかわる手順に「なしで作ります」と添える。その物だけの手順は出さない', () => {
    const problems = omitted.flatMap(({ at, out, r, d }) => {
      const names = out.map(short);
      const base = recipe(d);
      return [
        ...(r.ingredients.some((x) => out.includes(x.ingredientId)) ? [`${at}: 材料に残っている`] : []),
        ...(r.steps.some((s) => s.use.some((u) => out.includes(u.ingredientId))) ? [`${at}: 手順の材料に残っている`] : []),
        ...r.steps
          .filter((s) => names.some((n) => s.text.includes(n) && !d.ingredients.some((x) => !out.includes(x.ingredientId) && short(x.ingredientId).includes(n))))
          .filter((s) => !s.tips.some((t) => t.endsWith('なしで作ります。')))
          .map((s) => `${at}: 「${s.text}」に添えていない`),
        ...(r.steps.length === 0 || base.steps.length - r.steps.length > 2 ? [`${at}: 手順が減りすぎ（${base.steps.length}→${r.steps.length}）`] : []),
      ];
    });
    expect(problems).toEqual([]);
  });
});

describe('代わりに使える物', () => {
  it('調味料ではなく、その料理にまだ入っていない物だけ。量も入っている', () => {
    const problems = replaced.flatMap(({ d, to, at }) => [
      ...(ing(to.ingredientId).pantry ? [`${at}: 調味料`] : []),
      ...(d.ingredients.some((x) => x.ingredientId === to.ingredientId) ? [`${at}: もう入っている`] : []),
      ...(to.amount > 0 ? [] : [`${at}: 量がない`]),
    ]);
    expect(problems).toEqual([]);
    expect(replaced.length).toBeGreaterThan(200);
  });

  it('料理名に出ている食材は、替えても名前のとおりになる物だけ', () => {
    const ok = (dish: string, from: string, to: string) => keepsName(dish, named(from), named(to));
    expect(ok('牛丼', '牛こま切れ肉', '牛薄切り肉')).toBe(true);
    expect(ok('牛丼', '牛こま切れ肉', '豚こま切れ肉')).toBe(false);
    expect(ok('ビーフブリトー', '牛こま切れ肉', '豚こま切れ肉')).toBe(false);
    expect(ok('肉じゃが', '牛こま切れ肉', '豚こま切れ肉')).toBe(true);
    expect(ok('豚の生姜焼き', '豚ロース薄切り肉', '豚こま切れ肉')).toBe(true);
    expect(ok('鶏肉のトマト煮', '鶏もも肉', '鶏むね肉')).toBe(true);
    expect(ok('きのこのリゾット', 'しめじ', 'エリンギ')).toBe(true);
    expect(ok('ゴーヤチャンプルー', '木綿豆腐', '絹ごし豆腐')).toBe(true);
    // この料理では替えない、と決めた物。
    const of = (name: string, from: string) => ALL_DISHES.find((d) => d.name === name)!.ingredients.find((x) => x.ingredientId === named(from).id)!.instead;
    expect(of('ゴーヤチャンプルー', '木綿豆腐')).toBeUndefined();
    expect(of('さばの味噌煮', '長ねぎ')).toBeUndefined();
  });

  it('替えた作り方の文に、もとの食材の名前が残らない', () => {
    const problems = replaced.flatMap(({ d, from, to, at, r }) => {
      const name = short(from);
      // 新玉ねぎ（玉ねぎ）のように、代わりの食材もその名前で呼べる物と、ほかの材料の名前に入っている物は、残ってよい。
      const others = [to.ingredientId, ...d.ingredients.map((x) => x.ingredientId).filter((id) => id !== from)].map(short);
      if (others.some((n) => n.includes(name))) return [];
      return lines(r).filter((t) => t.includes(name)).map((t) => `${at}: ${t}`);
    });
    expect(problems).toEqual([]);
  });

  it('材料の表と手順には、代わりの食材と量が出る', () => {
    const problems = replaced.flatMap(({ from, to, at, r, d }) => {
      const item = r.ingredients.find((x) => x.ingredientId === to.ingredientId);
      const wasUsed = recipe(d).steps.some((s) => s.use.some((u) => u.ingredientId === from));
      return [
        ...(item?.amount ? [] : [`${at}: 材料に量がない`]),
        ...(r.ingredients.some((x) => x.ingredientId === from) ? [`${at}: もとの食材が残っている`] : []),
        ...(wasUsed && !r.steps.some((s) => s.use.some((u) => u.ingredientId === to.ingredientId)) ? [`${at}: 手順に出てこない`] : []),
      ];
    });
    expect(problems).toEqual([]);
  });

  it('下ごしらえの違う物は、言いかえてある', () => {
    const ODD =
      /しめじ(は|を)(軸|薄切り|半分)|いかは(殻|背わた)|ミニトマト(は|を|、)*(くし形|角切り|薄い輪切り|小さめの角切り)|小ねぎ(は|を)(斜め|みじん|細いせん切り)|エリンギは(ほぐ|石づき)|まいたけは石づき|鶏ささみの厚いところ|スライスチーズをちらす/;
    expect(replaced.flatMap(({ at, r }) => lines(r).filter((t) => ODD.test(t)).map((t) => `${at}: ${t}`))).toEqual([]);
  });

  it('言いかえは、どれもどこかの料理で使っている', () => {
    // 言いかえの前の文（食材の名前だけを替えた文）は、その言いかえを空にした料理のデータで作る。
    const plain = {
      ...defaultCatalog,
      dishById: new Map(ALL_DISHES.map((d) => [d.id, { ...d, ingredients: d.ingredients.map((x) => ({ ...x, instead: x.instead?.map(({ ingredientId, amount }) => ({ ingredientId, amount })) })) }])),
    };
    const unused = Object.entries(SAY).flatMap(([from, tos]) =>
      Object.entries(tos).flatMap(([toId, say]) => {
        const texts = replaced
          .filter((x) => x.from === from && x.to.ingredientId === toId)
          .flatMap(({ d, to }) => lines(recipeOfDish(state, plain, d.id, [{ dishId: d.id, from, to }])!));
        return say.filter(([a], i) => !texts.some((t) => say.slice(0, i).reduce((s, [x, y]) => s.replaceAll(x, y), t).includes(a))).map(([a]) => `${short(from)}→${short(toId)}: ${a}`);
      }),
    );
    expect(unused).toEqual([]);
    expect(RECIPES.size).toBeGreaterThan(0);
  });

  it('牛肉のかわりに豚肉や鶏肉を使うときは、しっかり火を通すように添える', () => {
    const d = ALL_DISHES.find((x) => x.name === '肉じゃが')!;
    const pork = named('豚こま切れ肉').id;
    const beef = named('牛こま切れ肉').id;
    expect(lines(recipe(d, [{ dishId: d.id, from: beef, to: { ingredientId: pork, amount: 70 } }]))).toContain('赤いところがなくなるまで、しっかり火を通す。');
    expect(lines(recipe(d))).not.toContain('赤いところがなくなるまで、しっかり火を通す。');
  });
});

describe('家にないことが多い調味料', () => {
  it('調味料（家にあるものとして数える物）だけに付けてある', () => {
    expect(ALL_INGREDIENTS.filter((i) => i.rare).map((i) => i.id).sort()).toEqual([...RARE_PANTRY].sort());
    expect([...RARE_PANTRY].filter((id) => !ing(id).pantry)).toEqual([]);
  });
});
