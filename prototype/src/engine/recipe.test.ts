import { ALL_DISHES, ALL_INGREDIENTS, DEMO_ONBOARDING, defaultCatalog } from '../data';
import { amountText, createInitialState, recipeFor, recipeOfDish, recipesOfMeal } from './index';
import type { AppState, Dish, Ingredient } from './types';

const ing = (id: string): Ingredient => defaultCatalog.ingredientById.get(id)!;
const dish = (id: string): Dish => defaultCatalog.dishById.get(id)!;
const amount = (id: string, n: number) => amountText(ing(id), n);

/** 大人2人・小学生1人・幼児1人（卵アレルギー）。量の合計は 3.2。 */
const family = (): AppState => createInitialState(DEMO_ONBOARDING, defaultCatalog, '2026-12-21');
/** そのうち、子ども2人の分。 */
const KIDS = 1.2;

describe('amountText', () => {
  it('writes spoons the way a kitchen measures them', () => {
    expect(amount('soy_sauce', 2)).toBe('大さじ2');
    expect(amount('soy_sauce', 1.6)).toBe('大さじ1と1/2');
    expect(amount('soy_sauce', 0.5)).toBe('小さじ1と1/2');
    expect(amount('salt', 0.25)).toBe('小さじ1/4');
    expect(amount('salt', 0.64)).toBe('小さじ2/3');
    expect(amount('salt', 0.1)).toBe('少々');
    expect(amount('ginger', 3)).toBe('大さじ1');
    expect(amount('pepper', 0.32)).toBe('少々');
    expect(amount('pepper', 0.64)).toBe('小さじ2/3');
  });

  it('adds a measuring-cup hint when it would take many spoons', () => {
    expect(amount('salad_oil', 6.4)).toBe('大さじ6と1/2（約100ml）');
    expect(amount('flour', 11.2)).toBe('大さじ11（約100g）');
    expect(amount('soy_sauce', 4)).toBe('大さじ4');
  });

  it('rounds grams, and adds how much of the vegetable that is', () => {
    expect(amount('pork_komagire', 256)).toBe('260g');
    expect(amount('cabbage', 256)).toBe('260g（約1/4玉）');
    expect(amount('daikon', 480)).toBe('480g（約1/2本）');
    expect(amount('scallion', 16)).toBe('15g（約3本）');
    expect(amount('basil', 3.2)).toBe('3g（約6枚）');
    expect(amount('kiriboshi', 0.4)).toBe('1g');
    // 同じ量には、同じ目安。
    expect(amount('butter', 13)).toBe(amount('butter', 16));
  });

  it('writes milk, stock and coconut milk in ml, and a little of them in spoons', () => {
    expect(amount('dashi', 480)).toBe('500ml');
    expect(amount('dashi', 192)).toBe('190ml');
    expect(amount('dashi', 32)).toBe('大さじ2');
    expect(amount('coconut_milk', 256)).toBe('260ml（約2/3缶）');
  });

  it('never gives less than people need of things that cannot be cut', () => {
    expect(amount('salmon', 3.2)).toBe('3切れ');
    expect(amount('salmon', 3.5)).toBe('4切れ');
    expect(amount('egg', 0.3)).toBe('1個');
    expect(amount('gyoza_skin', 25.6)).toBe('26枚');
    expect(amount('udon', 2.6)).toBe('3玉');
  });

  it('halves and quarters what can be cut', () => {
    expect(amount('onion', 1.6)).toBe('1と1/2個');
    expect(amount('carrot', 0.8)).toBe('3/4本');
    expect(amount('lemon', 0.1)).toBe('1/4個');
    expect(amount('tofu_firm', 1.3)).toBe('1と1/2丁');
    expect(amount('potato', 5.2)).toBe('5個');
  });

  it('writes rice in 合, rounding up', () => {
    expect(amount('rice', 320)).toBe('2と1/2合');
    expect(amount('rice', 150)).toBe('1合');
    expect(amount('rice', 40)).toBe('1/2合');
  });

  it('has a readable amount for every ingredient of every dish and family size', () => {
    const bad: string[] = [];
    for (const d of ALL_DISHES) {
      for (const servings of [0.5, 1, 1.7, 2, 3.2, 5, 8]) {
        for (const x of d.ingredients) {
          const t = amount(x.ingredientId, x.amount * servings);
          if (!t || /NaN|undefined|Infinity|^0|小さじ0|大さじ0|約0/.test(t)) bad.push(`${d.id} ${x.ingredientId} ×${servings}: ${t}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('uses the same weights as the packs of the shopping list', () => {
    const bad = ALL_INGREDIENTS.flatMap((i) => {
      const m = i.pack && i.counter && i.per ? /^(?:(\d+)\/(\d+)|(\d+))(\D+?)（/.exec(i.pack.label) : null;
      if (!m || m[4] !== i.counter) return [];
      const count = m[3] ? Number(m[3]) : Number(m[1]) / Number(m[2]);
      return Math.abs(i.pack!.size - count * i.per!) < 1 ? [] : [`${i.id}: ${i.pack!.label} と ${i.per}/${i.counter}`];
    });
    expect(bad).toEqual([]);
  });
});

describe('recipeFor', () => {
  it('scales the ingredients and the steps to the people who eat', () => {
    const s = family();
    const r = recipeFor(s.household, defaultCatalog, dish('chicken_teriyaki'), 3.2, KIDS);
    expect(r.ingredients.map((x) => `${x.name} ${x.amount}`)).toContain('鶏もも肉 380g（約1と1/2枚）');
    expect(r.steps[1].use.map((x) => `${x.name} ${x.amount}`)).toEqual(['醤油 大さじ3', 'みりん 大さじ3', '料理酒 大さじ3', '砂糖 大さじ1と1/2']);
    expect(r.steps[2].minutes).toBe(6);
    const two = recipeFor(s.household, defaultCatalog, dish('chicken_teriyaki'), 2, KIDS);
    expect(two.ingredients[0].amount).toBe('240g（約3/4枚）');
  });

  it('says which part of a split ingredient a step uses', () => {
    const r = recipeFor(family().household, defaultCatalog, dish('nasu_pork_miso'), 3.2, 0);
    const oil = r.steps.flatMap((x) => x.use.filter((u) => u.ingredientId === 'salad_oil'));
    expect(oil.map((x) => x.part)).toEqual(['半分', '残り']);
    const twoThirds = recipeFor(family().household, defaultCatalog, dish('soboro_don'), 3.2, 0).steps.flatMap((x) =>
      x.use.filter((u) => u.ingredientId === 'sugar'),
    );
    expect(twoThirds.map((x) => x.part)).toEqual(['3分の2', '残り']);
  });

  it('scales the water', () => {
    const r = recipeFor(family().household, defaultCatalog, dish('mabo_tofu'), 3.2, 0);
    expect(r.steps.map((x) => x.water).filter(Boolean)).toEqual(['290ml']);
  });

  it('shows the steps and tips for children only when children eat', () => {
    const s = family();
    const withKids = recipeFor(s.household, defaultCatalog, dish('mabo_tofu'), 3.2, KIDS);
    const adults = recipeFor(s.household, defaultCatalog, dish('mabo_tofu'), 2, 0);
    expect(withKids.steps.filter((x) => x.kids)).toHaveLength(1);
    expect(adults.steps.filter((x) => x.kids)).toHaveLength(0);
    expect(withKids.steps.length).toBe(adults.steps.length + 1);
    const egg = (kids: boolean) => recipeFor(s.household, defaultCatalog, dish('oyakodon'), 2, kids ? KIDS : 0).steps.flatMap((x) => x.tips);
    expect(egg(true).some((t) => t.includes('子ども'))).toBe(true);
    expect(egg(false).some((t) => t.includes('子ども'))).toBe(false);
  });

  it('gives only the adults’ share of what is hot, because the children’s part is taken out before it goes in', () => {
    const { household } = family();
    const gochujang = (servings: number, kids: number) => {
      const r = recipeFor(household, defaultCatalog, dish('dakgalbi'), servings, kids);
      const step = r.steps.flatMap((x) => x.use).find((u) => u.ingredientId === 'gochujang')!;
      // 材料の一覧と、手順の量は同じ。
      expect(r.ingredients.find((x) => x.ingredientId === 'gochujang')!.amount).toBe(step.amount);
      return step.amount;
    };
    expect(gochujang(3.2, KIDS)).toBe('大さじ2');
    expect(gochujang(2, 0)).toBe('大さじ2');
    expect(gochujang(3, 0)).toBe('大さじ3');
    // 子どもだけで食べる日は、減らしようがない。
    expect(gochujang(1.2, KIDS)).toBe('大さじ1');
    // 辛みでない材料は、みんなの分。
    const r = recipeFor(household, defaultCatalog, dish('dakgalbi'), 3.2, KIDS);
    expect(r.ingredients.find((x) => x.ingredientId === 'soy_sauce')!.amount).toBe(amount('soy_sauce', 0.75 * 3.2));
  });

  it('takes the hot part from who is at the table that day', () => {
    const s = family();
    const day = s.meals.find((m) => m.kind === 'normal')!;
    const paste = (absent: string[], servings: number) =>
      recipesOfMeal(s, defaultCatalog, { ...day, dishIds: ['green_curry'], absentMemberIds: absent, servings })[0].ingredients.find(
        (x) => x.ingredientId === 'green_curry_paste',
      )!.amount;
    const kids = s.household.members.filter((m) => m.ageBand === 'child' || m.ageBand === 'preschool').map((m) => m.id);
    const adult = s.household.members.find((m) => m.ageBand === 'adult')!.id;
    expect(paste([], 3.2)).toBe('25g（約1/2袋）');
    expect(paste(kids, 2)).toBe('25g（約1/2袋）');
    expect(paste([adult], 2.2)).toBe('10g（約1/4袋）');
    expect(recipeOfDish(s, defaultCatalog, 'green_curry')!.ingredients.find((x) => x.ingredientId === 'green_curry_paste')!.amount).toBe('25g（約1/2袋）');
  });

  it('shows no steps for a favourite whose ingredients the family changed (they may have left out an allergen)', () => {
    const s = family();
    const hamburg = dish('hamburg');
    const noEgg = hamburg.ingredients.filter((x) => x.ingredientId !== 'egg');
    s.household.favorites = [{ dishId: 'hamburg', overrides: noEgg }];
    const r = recipeFor(s.household, defaultCatalog, hamburg, 3.2, KIDS);
    expect(r.steps).toEqual([]);
    expect(r.ingredients.map((x) => x.name)).not.toContain('卵');
    // 量だけを変えた定番は、その量で手順を出す。
    s.household.favorites = [{ dishId: 'hamburg', overrides: hamburg.ingredients.map((x) => ({ ...x, amount: x.amount * 2 })) }];
    const more = recipeFor(s.household, defaultCatalog, hamburg, 1, KIDS);
    expect(more.steps.length).toBeGreaterThan(3);
    expect(more.ingredients[0].amount).toBe('200g');
  });

  it('shows no steps for a dish the family typed in', () => {
    const s = family();
    const own: Dish = { ...dish('hamburg'), id: 'custom_1', name: 'おばあちゃんの煮物', ingredients: [] };
    s.household.customDishes = [own];
    const r = recipeOfDish(s, defaultCatalog, 'custom_1')!;
    expect(r).toMatchObject({ name: 'おばあちゃんの煮物', steps: [], ingredients: [] });
    expect(recipeOfDish(s, defaultCatalog, 'nothing')).toBeNull();
  });
});

describe('recipesOfMeal', () => {
  it('gives the recipes of the day in the order of the menu, for the people at home', () => {
    const s = family();
    const meal = s.meals.find((m) => m.kind === 'normal')!;
    const all = recipesOfMeal(s, defaultCatalog, meal);
    expect(all.map((r) => r.dishId)).toEqual(meal.dishIds);
    expect(all.every((r) => r.steps.length > 0 && r.servings === meal.servings)).toBe(true);
    const kids = s.household.members.filter((m) => m.ageBand === 'child' || m.ageBand === 'preschool').map((m) => m.id);
    const adultsOnly = recipesOfMeal(s, defaultCatalog, { ...meal, dishIds: ['buta_kimchi'], absentMemberIds: kids, servings: 2 });
    expect(adultsOnly[0].steps.some((x) => x.kids)).toBe(false);
  });

  it('gives nothing on a day when everyone eats out', () => {
    const s = family();
    const meal = { ...s.meals[0], absentMemberIds: s.household.members.map((m) => m.id) };
    expect(recipesOfMeal(s, defaultCatalog, meal)).toEqual([]);
  });
});
