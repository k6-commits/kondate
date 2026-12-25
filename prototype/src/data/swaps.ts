// 「いまある物で作る」のための、料理の材料のしるし（DESIGN.md 3-21）。
// - なくても作れる物（薬味・添え野菜・彩りの野菜）：OPTIONAL。家になければ、入れずに作る。
// - 代わりに使える物と、その量：食材マスタの substitutes から作る（withSwaps）。料理名に出ている食材は、替えても名前の
//   とおりになる物だけ（牛丼の牛こまは、牛薄切り肉には替えるが、豚こまには替えない）。
import type { Dish, DishIngredient, Ingredient, SubstituteUse } from '../engine/types';

/**
 * なくても作れる物（料理の id → 食材の id）。料理名に出ている物、味の決め手になる物（たれのレモン汁など）は入れない。
 * 手順の文はそのまま使えるように選ぶ（料理モードでは、その手順に「小ねぎは、なしで作ります」と添える）。
 */
export const OPTIONAL: Readonly<Record<string, readonly string[]>> = {
  // 和食
  oyakodon: ['mitsuba'],
  chikuzenni: ['konnyaku', 'shiitake'],
  chicken_shioyaki: ['lemon'],
  shogayaki: ['cabbage'],
  negi_shio_pork: ['lemon'],
  tonkatsu: ['cabbage'],
  curry_rice: ['carrot'],
  nikujaga: ['shirataki', 'carrot'],
  shio_nikujaga: ['carrot'],
  sukiyaki: ['shungiku', 'shirataki', 'shiitake'],
  tsukune_shio: ['green_onion', 'shiso'],
  salmon_shioyaki: ['daikon'],
  saba_shioyaki: ['daikon'],
  sanma_shioyaki: ['daikon'],
  saba_miso: ['green_onion'],
  aji_fry: ['cabbage'],
  chanchan_yaki: ['shimeji'],
  niku_dofu: ['shirataki'],
  atsuage_miso: ['green_pepper', 'carrot'],
  tofu_steak: ['scallion'],
  // 洋食
  pork_saute: ['broccoli'],
  cream_stew: ['broccoli', 'carrot'],
  hayashi_rice: ['shimeji'],
  keema_curry: ['carrot'],
  meat_sauce_pasta: ['carrot'],
  taco_rice: ['tomato'],
  salmon_foil: ['shimeji'],
  ebi_fry: ['cabbage'],
  omurice: ['frozen_mixed_veg'],
  // 中華
  pork_cabbage_miso: ['green_pepper'],
  subuta: ['carrot'],
  chinjao_rosu: ['bamboo_shoot'],
  gyoza: ['chinese_chives'],
  ebi_chili: ['green_onion'],
  kanitama: ['green_onion', 'shiitake'],
  tomato_egg: ['green_onion'],
  mabo_tofu: ['green_onion'],
  // ラク日
  tamago_udon: ['green_onion'],
  deli_karaage_plate: ['cabbage'],
  natto_gohan_miso: ['scallion'],
  hiyashi_chuka: ['tomato'],
  yakisoba: ['carrot', 'bean_sprouts'],
  pork_moyashi_range: ['scallion'],
  shirasu_don: ['scallion'],
  kitsune_soba: ['green_onion'],
  // 韓国・イタリア
  buta_kimchi: ['chinese_chives'],
  bulgogi: ['chinese_chives', 'carrot'],
  bibimbap: ['carrot'],
  dakgalbi: ['sweet_potato'],
  japchae: ['shiitake', 'carrot'],
  sundubu_jjigae: ['green_onion'],
  samgyeopsal: ['green_onion'],
  // タイ・ベトナム・ほかのアジア
  gapao_rice: ['paprika'],
  green_curry: ['paprika', 'bamboo_shoot', 'basil'],
  khao_man_gai: ['green_onion', 'cucumber'],
  pad_thai: ['peanuts', 'lemon'],
  moo_gratiem: ['cucumber', 'cilantro'],
  kai_jiao: ['scallion', 'lettuce'],
  swordfish_nampla: ['lettuce', 'cilantro'],
  kaeng_jued: ['carrot', 'green_onion'],
  beef_pho: ['scallion', 'cilantro', 'lemon'],
  com_ga: ['carrot', 'cilantro'],
  ca_kho: ['green_onion'],
  dau_sot_ca: ['scallion'],
  cha_gio: ['carrot', 'shiitake', 'lettuce', 'lemon'],
  nasi_goreng: ['cucumber', 'paprika'],
  // インド・メキシコ
  tandoori_chicken: ['lemon'],
  salmon_tikka: ['lettuce', 'lemon'],
  chicken_quesadilla: ['green_pepper'],
  beef_burrito: ['lettuce'],
  cod_veracruz: ['green_pepper', 'lemon'],
  garlic_shrimp_mx: ['lemon', 'lettuce', 'canned_corn'],
  huevos_rancheros: ['green_pepper', 'cheese_pizza'],
  chicken_tinga: ['lettuce'],
  beef_tomato_mx: ['green_pepper'],
  // 副菜
  kinpira_gobo: ['carrot'],
  hijiki_ni: ['carrot'],
  kiriboshi_ni: ['carrot'],
  potato_salad: ['cucumber', 'carrot', 'ham'],
  green_salad: ['tomato', 'cucumber'],
  coleslaw: ['carrot', 'canned_corn'],
  harusame_salad: ['ham', 'carrot'],
  choregi_salad: ['cucumber'],
  octopus_carpaccio: ['cherry_tomato'],
  caprese: ['basil'],
  yam_woon_sen: ['cherry_tomato', 'cilantro'],
  nama_harumaki: ['carrot', 'cucumber'],
  cucumber_raita: ['tomato'],
  potato_sabzi: ['onion'],
  mexican_bean_salad: ['lettuce'],
  // 汁物
  miso_tofu_wakame: ['green_onion'],
  tonjiru: ['burdock', 'konnyaku', 'green_onion'],
  kenchinjiru: ['burdock'],
  kakitama_jiru: ['scallion'],
  asari_miso: ['scallion'],
  minestrone: ['potato', 'bacon'],
  wakame_soup: ['scallion'],
  chinese_egg_soup: ['green_onion'],
  kinoko_miso: ['enoki'],
  kongnamul_guk: ['scallion'],
  stracciatella_soup: ['onion'],
  tom_yum_kung: ['cherry_tomato', 'cilantro'],
  mexican_bean_soup: ['canned_corn'],
};

/** 代わりの食材の量（もとの食材1あたり）。ないものは、同じ量・同じ数え方。 */
const RATIO: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  shiitake: { shimeji: 20 }, // 1個 → 20g
  tomato: { cherry_tomato: 8 }, // 1個 → 8個
  cherry_tomato: { tomato: 1 / 8 },
  green_pepper: { paprika: 1 / 4 }, // 4個 → 1個
  paprika: { green_pepper: 4 },
  cheese_pizza: { cheese_slice: 1 / 18 }, // 18g → 1枚
};

/** この料理では、ほかの物に替えない食材（形や量が、その食材でないと別の料理になる）。 */
const KEEP: Readonly<Record<string, readonly string[]>> = {
  goya_champuru: ['tofu_firm'],
  sag_tofu: ['tofu_firm'],
  tonkatsu: ['pork_loin_cutlet'],
  pork_saute: ['pork_loin_cutlet'],
  samgyeopsal: ['pork_belly'],
  sukiyaki: ['green_onion'],
  niku_dofu: ['green_onion'],
  // 長く煮たり、焼き色をつけたりするので、小ねぎではとけてしまう。
  saba_miso: ['green_onion'],
  ca_kho: ['green_onion'],
  tom_yum_kung: ['shrimp'],
};

type Say = readonly (readonly [from: string, to: string])[];

/**
 * 替えた食材で下ごしらえが違う物の、手順の文の言いかえ（食材の名前を替えたあとの文に、前から順に当てる）。
 * どれも、どこかの料理で使っている言い方（swaps.test.ts で確かめる）。
 */
export const SAY: Readonly<Record<string, Readonly<Record<string, Say>>>> = {
  shrimp: {
    squid: [
      ['いかは殻と背わたを取り、2分ゆでて火を通し、厚みを半分に切る', 'いかはわたを取って細切りにし、2分ゆでて火を通す'],
      ['いかは殻と背わたを取り', 'いかはわたを取って1cm幅に切り'],
      ['いかは殻と背わたを取る', 'いかはわたを取って1cm幅に切る'],
    ],
  },
  shiitake: {
    shimeji: [
      ['玉ねぎとしめじは薄切りにする', '玉ねぎは薄切りにし、しめじは石づきを取ってほぐす'],
      ['しめじは薄切りにし', 'しめじは石づきを取ってほぐし'],
      ['しめじは半分に切る', 'しめじは石づきを取ってほぐす'],
      ['しめじは軸を取る', 'しめじは石づきを取ってほぐす'],
    ],
  },
  shimeji: {
    maitake: [['まいたけは石づきを取ってほぐ', 'まいたけは手でほぐ']],
    eringi: [
      ['エリンギとえのきは石づきを切り、エリンギはほぐし', 'えのきは石づきを切り、エリンギは薄切りにし'],
      ['エリンギは石づきを取ってほぐし', 'エリンギは薄切りにし'],
      ['エリンギは石づきを取ってほぐす', 'エリンギは薄切りにする'],
    ],
  },
  tomato: {
    cherry_tomato: [
      ['ミニトマトとモッツァレラチーズを、薄い輪切りにする', 'ミニトマトは4つに切り、モッツァレラチーズはひと口大に切る'],
      ['きゅうりとミニトマトを、小さめの角切りにする', 'きゅうりは小さめの角切りにし、ミニトマトは4つに切る'],
      ['ミニトマトを、ひと口大に切る', 'ミニトマトを、4つに切る'],
      ['ミニトマトは角切りにする', 'ミニトマトは4つに切る'],
      ['ミニトマトはくし形に切る', 'ミニトマトは4つに切る'],
      ['ミニトマトは小さめの角切り', 'ミニトマトは4つに切り'],
      ['ミニトマトは角切り', 'ミニトマトは4つに切り'],
      ['ミニトマトはくし形', 'ミニトマトは4つに切り'],
    ],
  },
  cherry_tomato: {
    tomato: [
      ['あさり、トマト、酒、水を入れ', 'あさり、ひと口大に切ったトマト、酒、水を入れ'],
      ['幼児の分のトマトは、4つに切る', '幼児の分のトマトは、小さめに切る'],
      ['トマトは4つに切り', 'トマトは小さめの角切りにし'],
      ['トマトは4つに切る', 'トマトは小さめの角切りにする'],
    ],
  },
  green_onion: {
    scallion: [
      ['小ねぎは細いせん切りにして水にさらす', '小ねぎは5cmに切って水にさらす'],
      ['小ねぎは斜め薄切り', '小ねぎは小口切り'],
      ['小ねぎは斜め切り', '小ねぎは3cm'],
      ['小ねぎはみじん切り', '小ねぎは小口切り'],
      ['小ねぎをみじん切り', '小ねぎを小口切り'],
    ],
  },
  chicken_breast: {
    chicken_tender: [
      ['鶏ささみは薄いそぎ切りにする', '鶏ささみは筋を取って、薄いそぎ切りにする'],
      ['鶏ささみの厚いところを開き', '鶏ささみは筋を取り'],
    ],
  },
  cheese_pizza: { cheese_slice: [['スライスチーズをちらす', 'スライスチーズをちぎってのせる']] },
};

/** 料理名の、外国語の呼び方（「ビーフブリトー」の牛こまを、豚こまに替えないため）。 */
const SAME_WORD: readonly (readonly [string, string])[] = [
  ['ビーフ', '牛'],
  ['ポーク', '豚'],
  ['チキン', '鶏'],
  ['サーモン', '鮭'],
  ['シュリンプ', 'えび'],
];

/** 食材の別名（「ブラックタイガー」「生姜焼き用」「すき焼き用」）と同じでも、料理名では食材を指していない言葉。 */
const NOT_FOOD = /タイ|生姜焼き|すき焼き/g;

const KANJI = /[\u4e00-\u9fff]/;

/** 料理名と食材の名前に、どちらにも出ている言葉（いちばん長いもの。漢字は1文字から、かなは2文字から）。 */
function sharedWords(dishName: string, names: readonly string[]): string[] {
  const found: string[] = [];
  for (let from = 0; from < dishName.length; from++) {
    for (let to = dishName.length; to > from; to--) {
      const word = dishName.slice(from, to);
      if (!(word.length >= 2 || KANJI.test(word))) break;
      if (/[（）・〜]/.test(word) || !names.some((n) => n.includes(word))) continue;
      if (!found.some((f) => f.includes(word))) found.push(word);
      break;
    }
  }
  return found;
}

/** その料理で、from のかわりに to を使っても、料理名のとおりになるか。 */
export function keepsName(dishName: string, from: Ingredient, to: Ingredient): boolean {
  const name = SAME_WORD.reduce((n, [foreign, word]) => n.replaceAll(foreign, word), dishName).replace(NOT_FOOD, '・');
  const generic = from.genericAliases ?? [];
  const others = [to.name, ...to.aliases, ...(to.genericAliases ?? [])];
  return sharedWords(name, [from.name, ...from.aliases, ...generic]).every(
    // 「鶏肉のトマト煮」の鶏肉、「きのこのリゾット」のきのこは、同じ種類の物ならどれでもよい。
    (w) => others.some((n) => n.includes(w)) || (to.kind === from.kind && generic.some((g) => g.includes(w))),
  );
}

/** 料理の材料に、なくても作れるしるし（optional）と、代わりに使える物（instead）を付ける。 */
export function withSwaps(dish: Dish, ingredientById: ReadonlyMap<string, Ingredient>): Dish {
  const optional = OPTIONAL[dish.id] ?? [];
  const inDish = new Set(dish.ingredients.map((x) => x.ingredientId));
  const ingredients = dish.ingredients.map((x): DishIngredient => {
    const from = ingredientById.get(x.ingredientId);
    if (!from || from.pantry) return x;
    const instead = (KEEP[dish.id]?.includes(from.id) ? [] : (from.substitutes ?? []))
      .map((id) => ingredientById.get(id))
      .filter((to): to is Ingredient => !!to && !to.pantry && !inDish.has(to.id))
      // 数え方の違う物は、量の換算（RATIO）があるときだけ。
      .filter((to) => (to.unit === from.unit || RATIO[from.id]?.[to.id] !== undefined) && keepsName(dish.name, from, to))
      .map((to) => {
        const use: SubstituteUse = { ingredientId: to.id, amount: Math.round(x.amount * (RATIO[from.id]?.[to.id] ?? 1) * 1000) / 1000 };
        const say = SAY[from.id]?.[to.id];
        return say ? { ...use, say: [...say] } : use;
      });
    if (instead.length === 0 && !optional.includes(from.id)) return x;
    return { ...x, ...(optional.includes(from.id) ? { optional: true as const } : {}), ...(instead.length > 0 ? { instead } : {}) };
  });
  return { ...dish, ingredients };
}

/**
 * 常備品のうち、家にないことが多い物。「いまある物で作る」では、家にあるものとして数えるが、料理の札に「ナンプラーを使います」と書く。
 */
export const RARE_PANTRY: ReadonlySet<string> = new Set([
  'nampla', 'oyster_sauce', 'doubanjiang', 'tianmianjiang', 'gochujang', 'chili_powder', 'curry_powder', 'sweet_chili_sauce', 'parmesan',
]);
