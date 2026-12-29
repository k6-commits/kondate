// 食べものの絵の検査：食材・料理・献立・設定の札に、いつも正しい絵が出ること（まちがった絵・ない絵・使わない絵がないこと）。
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AppState, Dish, Protein } from '../engine';
import { CUISINE_LABEL, MEALS_LABEL, PROTEIN_LABEL, createInitialState } from '../engine';
import { ALLERGENS, ALL_DISHES, ALL_INGREDIENTS, DEMO_ONBOARDING, EXTRA_DISHES, defaultCatalog } from '../data';
import { CUISINE_ART, DISH_ART, MAX_DISH_ART, MEALS_ART, PROTEIN_ART, SAME_PICTURE, artNames, artUrl, dishArt, ingredientArt, mealArt } from './art';
import { ALLERGEN_ART, GOAL_ART, QUICK_ART, SET_TABS, TIME_ART, allergenArt, quickArt } from './personal';

const DIR = fileURLToPath(new URL('./art/', import.meta.url));
const files = readdirSync(DIR).filter((f) => f.endsWith('.webp'));

/** できあがりの形の絵。材料の絵でなくても、その料理に出してよい。 */
const FINISHED = new Set(['karaage', 'hamburg', 'gyoza', 'pork_cutlet', 'potato_salad', 'toast']);

/** 食材ではない絵（メニュー・見出し・案内）。 */
const SCENES = ['hero', 'talk', 'dinner', 'calendar', 'basket', 'cups', 'purse', 'timer', 'notebook', 'bento', 'toast', 'eatout', 'pot', 'fridge', 'bell'];

/** 体に合わせる画面（DESIGN.md 3-22）で使う絵：目的・設定の札・食べた物・アレルギーの品目・太陽と月。 */
const PERSONAL = [
  ...Object.values(GOAL_ART),
  ...SET_TABS.map((t) => t.art),
  ...[...defaultCatalog.quick.keys()].map(quickArt),
  ...ALLERGENS.map((a) => allergenArt(a.id)),
  ...Object.values(TIME_ART),
];

const custom = (name: string): Dish => ({ ...ALL_DISHES[0], id: 'custom_1', name, ingredients: [], custom: true });

describe('食材の絵', () => {
  it('買い物リストに出るどの食材にも、絵がある', () => {
    const missing = ALL_INGREDIENTS.filter((i) => !ingredientArt(i.id)).map((i) => i.id);
    expect(missing).toEqual([]);
  });

  it('似た食材の絵を使う決まりは、ある食材と、ある絵だけを指す（id と同じ名前の絵があるときは書かない）', () => {
    for (const [id, art] of Object.entries(SAME_PICTURE)) {
      expect(defaultCatalog.ingredientById.has(id), id).toBe(true);
      expect(artUrl(art), `${id} → ${art}`).toBeTruthy();
      expect(artUrl(id), `${id} の絵がある`).toBeUndefined();
    }
  });

  it('知らない食材には、絵を出さない', () => {
    expect(ingredientArt('no_such_food')).toBeNull();
    expect(artUrl('no_such_food')).toBeUndefined();
  });
});

describe('料理の絵', () => {
  const all = [...ALL_DISHES, ...EXTRA_DISHES];

  it('夕食・朝ごはん・お弁当・お昼のどの料理にも、1〜3枚の絵がある（同じ絵は重ねない）', () => {
    for (const d of all) {
      const arts = dishArt(d, defaultCatalog);
      expect(arts.length, d.id).toBeGreaterThanOrEqual(1);
      expect(arts.length, d.id).toBeLessThanOrEqual(MAX_DISH_ART);
      expect(new Set(arts).size, d.id).toBe(arts.length);
      for (const a of arts) expect(artUrl(a), `${d.id} → ${a}`).toBeTruthy();
    }
  });

  it('出すのは、その料理の材料か、できあがりの形だけ（入っていない食べものは出さない）', () => {
    for (const d of all) {
      // 缶づめのトマト・コーンは、料理の中では食材の絵で出す
      const inside = d.ingredients.flatMap((x) => {
        const art = ingredientArt(x.ingredientId);
        return art === 'can_tomato' ? ['can_tomato', 'tomato'] : art === 'can_corn' ? ['can_corn', 'corn'] : art ? [art] : [];
      });
      const wrong = dishArt(d, defaultCatalog).filter((a) => !inside.includes(a) && !FINISHED.has(a));
      expect(wrong, `${d.id} ${d.name}`).toEqual([]);
    }
  });

  it('手で決めた絵は、ある料理だけに書く', () => {
    const ids = new Set(all.map((d) => d.id));
    expect(Object.keys(DISH_ART).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('主菜の肉・魚・卵・豆腐が、いちばん前に出る', () => {
    const first = (name: string) => dishArt(ALL_DISHES.find((d) => d.name === name) as Dish, defaultCatalog)[0];
    expect(first('さばの味噌煮')).toBe('mackerel');
    expect(first('鶏の唐揚げ')).toBe('karaage');
    expect(first('肉豆腐')).toBe('tofu');
    expect(first('鶏むねとブロッコリーの塩炒め')).toBe('chicken');
  });

  it('家族が書いた料理（材料がわからない）は、名前に出てくる食べものの絵。なければ、おなべの絵', () => {
    expect(dishArt(custom('ばあばの鶏大根'), defaultCatalog)).toEqual(['chicken', 'daikon']);
    expect(dishArt(custom('なすとトマトのパスタ'), defaultCatalog)).toEqual(['eggplant', 'tomato', 'pasta']);
    expect(dishArt(custom('パパの得意料理'), defaultCatalog)).toEqual(['pot']);
    // 牛乳は、牛肉ではない
    expect(dishArt(custom('牛乳スープ'), defaultCatalog)).not.toContain('beef');
  });

  it('みんな外で食べる日は、料理ではなく外食の絵', () => {
    const s: AppState = createInitialState(DEMO_ONBOARDING, defaultCatalog, '2026-11-09');
    const meal = s.meals[0];
    expect(mealArt(s, defaultCatalog, meal)).toEqual(dishArt(defaultCatalog.dishById.get(meal.dishIds[0]) as Dish, defaultCatalog));
    const out = { ...meal, absentMemberIds: s.household.members.map((m) => m.id) };
    expect(mealArt({ ...s, meals: [out, ...s.meals.slice(1)] }, defaultCatalog, out)).toEqual(['eatout']);
    expect(mealArt(s, defaultCatalog, { ...meal, dishIds: [] })).toEqual(['eatout']);
  });
});

describe('設定の札の絵', () => {
  it('国の料理・どの食事を決めるか・主菜の種類の、どれにも絵がある', () => {
    for (const g of Object.keys(CUISINE_LABEL) as (keyof typeof CUISINE_ART)[]) expect(artUrl(CUISINE_ART[g]), g).toBeTruthy();
    for (const m of Object.keys(MEALS_LABEL) as (keyof typeof MEALS_ART)[]) for (const a of MEALS_ART[m]) expect(artUrl(a), a).toBeTruthy();
    for (const p of [...Object.keys(PROTEIN_LABEL), 'none'] as Protein[]) expect(artUrl(PROTEIN_ART[p]), p).toBeTruthy();
  });

  it('国の料理の絵は、その国の料理に本当に使う食べもの（できあがりの形か、材料）', () => {
    for (const [genre, art] of Object.entries(CUISINE_ART)) {
      const uses = (d: Dish) => dishArt(d, defaultCatalog).includes(art) || d.ingredients.some((x) => ingredientArt(x.ingredientId) === art);
      expect(ALL_DISHES.some((d) => d.genre === genre && uses(d)), genre).toBe(true);
    }
  });
});

describe('体に合わせる画面の絵', () => {
  it('目的・設定の札・よくある食べ物・アレルギーの29品目の、どれにも絵がある', () => {
    expect(PERSONAL.filter((name) => !artUrl(name))).toEqual([]);
  });

  it('アレルギーの品目には、1つずつ違う絵', () => {
    expect(new Set(ALLERGENS.map((a) => allergenArt(a.id))).size).toBe(ALLERGENS.length);
  });

  it('違う名前の絵を使う決まりは、ある食べ物・ある品目だけに書く', () => {
    expect(Object.keys(QUICK_ART).filter((id) => !defaultCatalog.quick.has(id) || artUrl(id))).toEqual([]);
    const allergens = new Set<string>(ALLERGENS.map((a) => a.id));
    expect(Object.keys(ALLERGEN_ART).filter((id) => !allergens.has(id) || artUrl(id))).toEqual([]);
  });
});

describe('絵のファイル', () => {
  it('使わない絵は置かない（先に入れるファイルを増やさない）', () => {
    const used = new Set([
      ...ALL_INGREDIENTS.map((i) => ingredientArt(i.id)),
      ...[...ALL_DISHES, ...EXTRA_DISHES].flatMap((d) => dishArt(d, defaultCatalog)),
      ...Object.values(CUISINE_ART),
      ...Object.values(PROTEIN_ART),
      ...SCENES,
      ...PERSONAL,
    ]);
    expect(artNames().filter((n) => !used.has(n))).toEqual([]);
    expect(artNames()).toHaveLength(files.length);
  });

  it('1枚は小さく（16KB まで。はじめの画面の大きな絵だけ 100KB まで）、合わせて 1.3MB まで', () => {
    let total = 0;
    for (const f of files) {
      const size = statSync(DIR + f).size;
      total += size;
      expect(size, f).toBeLessThanOrEqual((f === 'hero.webp' ? 100 : 16) * 1024);
    }
    expect(total).toBeLessThanOrEqual(1.3 * 1024 * 1024);
  });
});
