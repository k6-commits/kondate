// 食べものの絵（scripts/food3d で作った 3D の絵を WebP にしたもの。art/）と、食材・料理・献立から絵を選ぶ決まり。
//
// 絵は飾りではなく中身を表す：その料理に本当に使う食材だけを出し、買い物の行と同じ絵にする。ちょうどの絵がない食材は、
// 似た食材の絵で代わりにする（下の SAME_PICTURE）。どれにも当てはまらなければ、絵を出さない（まちがった絵は出さない）。
// 読み上げには名前の文字があるので、絵の alt は空にする（components/Art.tsx）。
//
// エンジンとデータからは読まない（サーバーと Netlify の関数もエンジンを使うので、絵を持ち込まない）。
import type { AppState, Catalog, CuisineGenre, Dish, Ingredient, MealsScope, PlannedMeal, Protein } from '../engine';
import { findDish } from '../engine';
import { nobodyEats } from './lib';

const FILES = import.meta.glob<string>('./art/*.webp', { eager: true, query: '?url', import: 'default' });

/** 絵の名前（art/ のファイル名）→ URL。 */
const URLS = new Map(Object.entries(FILES).map(([path, url]) => [path.slice('./art/'.length, -'.webp'.length), url] as const));

export function artUrl(name: string): string | undefined {
  return URLS.get(name);
}

/** 用意してある絵の名前（検査用）。 */
export function artNames(): string[] {
  return [...URLS.keys()].sort();
}

/** 選択肢の札に添える絵：どの食事を決めるか（決める食事の数だけ並べる）。 */
export const MEALS_ART: Readonly<Record<MealsScope, readonly string[]>> = {
  dinner: ['dinner'],
  dinner_bento: ['bento', 'dinner'],
  three: ['toast', 'bento', 'dinner'],
};

/** 国の料理の行に添える絵（その国の代表の料理か材料）。 */
export const CUISINE_ART: Readonly<Record<CuisineGenre, string>> = {
  wa: 'rice',
  yo: 'hamburg',
  chu: 'gyoza',
  kr: 'kimchi',
  it: 'pasta',
  th: 'coconut',
  vn: 'cilantro',
  in: 'spice',
  eth: 'vinegar',
  mx: 'avocado',
};

/** 定番を選ぶときの、主菜の種類の見出しに添える絵。 */
export const PROTEIN_ART: Readonly<Record<Protein, string>> = {
  chicken: 'chicken',
  pork: 'pork',
  beef: 'beef',
  ground: 'ground',
  fish: 'salmon',
  seafood: 'shrimp',
  egg: 'egg',
  tofu: 'tofu',
  none: 'cabbage',
};

/** 食材の id と名前の違う絵。ここにない食材は、id と同じ名前の絵を使う。 */
export const SAME_PICTURE: Readonly<Record<string, string>> = {
  // 肉・魚
  chicken_thigh: 'chicken',
  chicken_breast: 'chicken',
  chicken_tender: 'chicken',
  chicken_drumette: 'chicken',
  chicken_wing: 'chicken',
  ground_chicken: 'ground',
  ground_pork: 'ground',
  ground_mixed: 'ground',
  pork_komagire: 'pork',
  pork_belly: 'pork',
  pork_loin_sliced: 'pork',
  pork_loin_cutlet: 'pork_cutlet',
  beef_komagire: 'beef',
  beef_sliced: 'beef',
  cod: 'whitefish',
  swordfish: 'whitefish',
  flounder: 'whitefish',
  sawara: 'whitefish',
  horse_mackerel: 'fish',
  hokke: 'fish',
  tuna_sashimi: 'tuna',
  tuna_can: 'can_fish',
  mackerel_can: 'can_fish',
  seafood_mix: 'shrimp',
  // 乳製品・豆腐
  cheese_pizza: 'cheese',
  cheese_slice: 'cheese',
  parmesan: 'cheese',
  mozzarella: 'cheese',
  fresh_cream: 'cream',
  plain_yogurt: 'yogurt',
  tofu_firm: 'tofu',
  tofu_silken: 'tofu',
  abura_age: 'aburaage',
  // 野菜・乾物・豆
  new_onion: 'onion',
  chinese_chives: 'chives',
  shungiku: 'komatsuna',
  mizuna: 'komatsuna',
  pea_shoots: 'komatsuna',
  nanohana: 'komatsuna',
  mitsuba: 'cilantro',
  snap_peas: 'edamame',
  canned_tomato: 'can_tomato',
  canned_corn: 'can_corn',
  dried_wakame: 'wakame',
  harusame: 'shirataki',
  mixed_beans: 'beans',
  peanuts: 'peanut',
  coconut_milk: 'coconut',
  // ごはん・麺・パン・皮
  udon: 'noodle_white',
  frozen_udon: 'noodle_white',
  somen: 'noodle_white',
  rice_noodle: 'noodle_white',
  chuka_men: 'noodle_yellow',
  yakisoba_men: 'noodle_yellow',
  soba: 'noodle_soba',
  roll_bread: 'roll',
  rice_flour_bread: 'bread',
  harumaki_skin: 'gyoza_skin',
  rice_paper: 'gyoza_skin',
  // 惣菜・冷凍・レトルト
  frozen_gyoza: 'gyoza',
  frozen_karaage: 'karaage',
  deli_karaage: 'karaage',
  frozen_mixed_veg: 'mixed_veg',
  deli_potato_salad: 'potato_salad',
  deli_croquette: 'croquette',
  retort_curry: 'pouch',
  frozen_mini_hamburg: 'hamburg',
  frozen_bento_side: 'bento',
  strawberry_jam: 'jam',
  // 調味料
  salad_oil: 'oil',
  dashi: 'stock',
  chicken_stock: 'stock',
  consomme: 'stock',
  katakuriko: 'flour',
  okonomiyaki_flour: 'flour',
  nampla: 'fish_sauce',
  oyster_sauce: 'sauce',
  yakiniku_tare: 'sauce',
  mentsuyu: 'soy_sauce',
  ponzu: 'vinegar',
  dressing: 'vinegar',
  gochujang: 'paste_red',
  doubanjiang: 'paste_red',
  sweet_chili_sauce: 'paste_red',
  tom_yum_paste: 'paste_red',
  tianmianjiang: 'paste_brown',
  green_curry_paste: 'paste_green',
  curry_powder: 'spice',
  chili_powder: 'spice',
};

/** 食材の絵の名前（買い物の行など）。絵がなければ null。 */
export function ingredientArt(ingredientId: string): string | null {
  const name = SAME_PICTURE[ingredientId] ?? ingredientId;
  return URLS.has(name) ? name : null;
}

// ---------------------------------------------------------------------------
// 料理の絵：使う食材から、主なものを3つまで
// ---------------------------------------------------------------------------

/** 1つの料理に出す絵の数の上限（大きい絵1つと、小さい絵2つ）。 */
export const MAX_DISH_ART = 3;

/**
 * 決まり（dishArt）で選ぶより、こちらのほうが分かりやすい料理。できあがりの形の絵があるもの（ハンバーグ・ぎょうざなど）と、
 * 衣の卵のような顔にならない食材が前に出てしまうもの。出すのは、その料理の材料か、できあがりの形だけ（検査：art.test.ts）。
 */
export const DISH_ART: Readonly<Record<string, readonly string[]>> = {
  karaage: ['karaage'],
  hamburg: ['hamburg', 'onion'],
  tofu_hamburg: ['hamburg', 'tofu', 'onion'],
  gyoza: ['gyoza', 'cabbage', 'chives'],
  tonkatsu: ['pork_cutlet', 'cabbage'],
  aji_fry: ['fish', 'cabbage'],
  ebi_fry: ['shrimp', 'cabbage'],
  omurice: ['egg', 'rice', 'chicken'],
  taco_rice: ['ground', 'lettuce', 'tomato'],
  stuffed_pepper: ['green_pepper', 'ground'],
  cabbage_roll: ['cabbage', 'ground'],
  meat_sauce_pasta: ['pasta', 'ground', 'tomato'],
  potato_salad: ['potato_salad'],
  corn_soup: ['corn', 'milk'],
  kinoko_miso: ['shimeji', 'enoki', 'miso'],
  // 朝ごはん・お弁当・お昼
  breakfast_onigiri: ['rice', 'nori', 'potato'],
  breakfast_zosui: ['rice', 'egg'],
  breakfast_toast_egg: ['toast', 'egg', 'cherry_tomato'],
  breakfast_ham_cheese_toast: ['toast', 'ham', 'cheese'],
  breakfast_pizza_toast: ['toast', 'cheese', 'sausage'],
  breakfast_french_toast: ['toast', 'egg', 'banana'],
  breakfast_jam_toast: ['toast', 'jam', 'banana'],
  breakfast_hotdog: ['roll', 'sausage', 'milk'],
  breakfast_rice_bread_banana: ['bread', 'banana', 'soy_milk'],
  breakfast_rice_bread_potage: ['bread', 'potato', 'soy_milk'],
  bento_onigiri: ['rice', 'salmon', 'chikuwa'],
  bento_sandwich: ['bread', 'ham', 'egg'],
  lunch_fried_rice: ['rice', 'egg', 'ham'],
  lunch_chicken_rice: ['chicken', 'rice', 'onion'],
  lunch_onigiri_tonjiru: ['rice', 'nori', 'pork'],
};

/** 香り・彩り・衣・皮など、料理の顔にならない食材（ほかに出すものがあれば出さない。名前に出てくる料理では出す）。 */
const SUPPORT = new Set([
  'garlic',
  'ginger',
  'scallion',
  'lemon',
  'mitsuba',
  'cilantro',
  'shiso',
  'myoga',
  'sesame',
  'katsuobushi',
  'nori',
  'milk',
  'butter',
  'panko',
  'flour',
  'katakuriko',
  'okonomiyaki_flour',
  'gyoza_skin',
  'harumaki_skin',
  'rice_paper',
  'parmesan',
  'fresh_cream',
  'red_chili',
  'peanuts',
]);

/** 多くの料理に入る食材は、少し後ろにする（どの日も玉ねぎの絵にならないように）。 */
const COMMON: Readonly<Record<string, number>> = { onion: 15, new_onion: 15, green_onion: 10, egg: 12 };

/** 主菜のたんぱく質の種類に当たる食材か（ベーコン・ハム・ウインナーは豚肉、ツナ缶・しらすは魚として数える）。 */
function isProtein(ing: Ingredient, protein: Protein): boolean {
  if (ing.kind === protein) return true;
  if (protein === 'pork') return ing.id === 'bacon' || ing.id === 'ham' || ing.id === 'sausage';
  if (protein === 'fish' || protein === 'seafood') return ing.kind === 'fish' || ing.kind === 'seafood';
  if (protein === 'chicken' || protein === 'ground') return ing.kind === 'processed';
  return false;
}

/** 料理の名前に出てくる食材か（「大根と油揚げの味噌汁」の大根・油揚げ）。 */
function isNamed(ing: Ingredient, dishName: string): boolean {
  return [ing.name, ...ing.aliases].some((w) => w.length >= 2 && dishName.includes(w));
}

/** 料理の中では、缶づめも食材の絵で出す（トマト煮は、缶ではなくトマト）。 */
const INSIDE: Readonly<Record<string, string>> = { can_tomato: 'tomato', can_corn: 'corn' };

/** 名前だけの料理（家族が書いた定番。材料がわからない）の名前に出てくる言葉と、絵。 */
const NAME_WORDS: readonly [RegExp, string][] = [
  [/から揚げ|唐揚げ|唐揚|からあげ/, 'karaage'],
  [/ハンバーグ/, 'hamburg'],
  [/ぎょうざ|餃子|ギョーザ|ギョウザ/, 'gyoza'],
  [/コロッケ/, 'croquette'],
  [/ポテトサラダ|ポテサラ/, 'potato_salad'],
  [/鮭|さけ|サーモン/, 'salmon'],
  [/鶏|とり肉|チキン/, 'chicken'],
  [/豚|ポーク/, 'pork'],
  [/牛(?!乳)|ビーフ/, 'beef'],
  [/ひき肉|挽肉|挽き肉|そぼろ|ミート/, 'ground'],
  [/卵|玉子|たまご|オムレツ/, 'egg'],
  [/豆腐/, 'tofu'],
  [/うどん|そうめん/, 'noodle_white'],
  [/焼きそば|焼そば|ラーメン/, 'noodle_yellow'],
  [/パスタ|スパゲ/, 'pasta'],
  [/チャーハン|炒飯|丼|どんぶり|ごはん|ご飯|おにぎり|ライス/, 'rice'],
];

/** 材料のわからない料理：名前に出てくる食材の絵（出てくる順に3つまで）。なければ、おなべの絵。 */
function artFromName(name: string, catalog: Catalog): string[] {
  const found: { at: number; art: string }[] = [];
  const add = (at: number, art: string | null) => {
    if (at >= 0 && art && URLS.has(art) && !found.some((f) => f.art === art)) found.push({ at, art });
  };
  for (const [word, art] of NAME_WORDS) add(name.search(word), art);
  for (const ing of catalog.ingredients) {
    if (ing.kind === 'seasoning' || ing.pantry || SUPPORT.has(ing.id)) continue;
    const word = [ing.name, ...ing.aliases].find((w) => w.length >= 2 && name.includes(w));
    const art = ingredientArt(ing.id);
    if (word) add(name.indexOf(word), art && (INSIDE[art] ?? art));
  }
  found.sort((a, b) => a.at - b.at);
  const names = found.map((f) => f.art).slice(0, MAX_DISH_ART);
  return names.length > 0 ? names : ['pot'];
}

/**
 * 料理の絵の名前（主なものから3つまで。はじめのものを大きく出す）。
 * 麺（麺の料理）→ 主菜の肉・魚・卵・豆腐 → 名前に出てくる食材 → ほかの野菜・きのこなど、の順。ごはんは、ほかが少ないときだけ。
 */
export function dishArt(dish: Dish, catalog: Catalog): string[] {
  const fixed = DISH_ART[dish.id];
  if (fixed) return [...fixed];
  const scored: { name: string; score: number; support: boolean }[] = [];
  let proteinSeen = false;
  dish.ingredients.forEach((x, i) => {
    const ing = catalog.ingredientById.get(x.ingredientId);
    const art = ingredientArt(x.ingredientId);
    if (!ing || !art) return;
    const rice = ing.id === 'rice';
    const named = !rice && isNamed(ing, dish.name);
    if ((ing.kind === 'seasoning' || ing.pantry) && !named && !rice) return;
    const first = !proteinSeen && isProtein(ing, dish.protein);
    if (first) proteinSeen = true;
    const support = SUPPORT.has(ing.id) || ing.kind === 'seasoning';
    let score = -i;
    if (first) score += 100;
    if (named) score += 80;
    if (ing.kind === 'noodle') score += 120;
    if (rice) score -= 30;
    if (support) score -= 70;
    if (!first && !named) score -= COMMON[ing.id] ?? 0;
    scored.push({ name: INSIDE[art] ?? art, score, support: support && !named });
  });
  scored.sort((a, b) => b.score - a.score);
  const main = scored.filter((s) => !s.support);
  const names = [...new Set((main.length > 0 ? main : scored).map((s) => s.name))].slice(0, MAX_DISH_ART);
  return names.length > 0 ? names : artFromName(dish.name, catalog);
}

/** 1日の献立の絵（主菜の絵）。みんな外で食べる日・料理のない日は、外食の絵。 */
export function mealArt(state: AppState, catalog: Catalog, meal: PlannedMeal): string[] {
  const main = nobodyEats(state, meal) ? undefined : findDish(state, catalog, meal.dishIds[0] ?? '');
  return main ? dishArt(main, catalog) : ['eatout'];
}
