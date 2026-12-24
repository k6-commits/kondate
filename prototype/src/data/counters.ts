// 食材の数え方（「3切れ」「1/2本」「2玉」）。作り方の分量の書き方（engine/recipe.ts）に使う。買い物リストは、売っている形（pack）で書く。
// - counter：数え方。ないものは、単位の表示（個・枚・丁）。
// - whole：半分や1/4に分けずに使うもの（魚の切り身・卵・皮・麺の玉など）。作り方の量を整数で書く。
// - per：g・ml で量る食材の、数え方1つ分の重さ。台所では量らないことが多い野菜などに、「260g（約1/4玉）」と目安を添える。
//   買い物リストの売り方（pack）と同じ目安にする（キャベツ1/2玉 約500g → 1玉1000g）。米は、合（150g）で書く。

// - pinch：小さじでこれより少なければ「少々」と書く（こしょう。既定は 1/6）。
// - spoon：大さじ1の重さ。大さじ5以上になるときだけ、「大さじ6と1/2（約100ml）」と添える（何杯も量らなくてよいように）。

export interface Counter {
  counter?: string;
  whole?: true;
  per?: number;
  spoon?: { size: number; unit: 'g' | 'ml' };
  pinch?: number;
}

function each(ids: string, c: Counter): Record<string, Counter> {
  return Object.fromEntries(ids.split(' ').map((id) => [id, c]));
}

/** 'cabbage:1000 lettuce:300' と書いて、数え方1つ分の重さを付ける。 */
function weights(counter: string, ids: string): Record<string, Counter> {
  return Object.fromEntries(
    ids.split(' ').map((x) => {
      const [id, per] = x.split(':');
      return [id, { counter, per: Number(per) }];
    }),
  );
}

export const COUNTERS: Readonly<Record<string, Counter>> = {
  ...each('salmon mackerel yellowtail cod swordfish flounder sawara', { counter: '切れ', whole: true }),
  ...each('saury horse_mackerel', { counter: '尾', whole: true }),
  ...each('hokke shiitake', { counter: '枚', whole: true }),
  ...each('sausage crab_stick okra red_chili', { counter: '本', whole: true }),
  ...each('chikuwa kamaboko carrot cucumber eggplant bitter_melon zucchini corn', { counter: '本' }),
  ...each('tuna_can mackerel_can', { counter: '缶' }),
  ...each('udon frozen_udon chuka_men yakisoba_men', { counter: '玉', whole: true }),
  ...each('retort_curry pasta_sauce', { counter: '袋', whole: true }),
  ...each('natto', { counter: 'パック', whole: true }),
  ...each('egg cherry_tomato koya_dofu frozen_gyoza deli_croquette', { whole: true }),
  ...each('gyoza_skin harumaki_skin rice_paper tortilla shiso bread ham', { whole: true }),

  ...weights('合', 'rice:150'),
  ...weights('枚', 'chicken_thigh:300 chicken_breast:300 pork_loin_cutlet:120 konnyaku:250 basil:0.5'),
  ...weights('本', 'chicken_tender:50 chicken_drumette:55 daikon:1000 green_onion:100 scallion:5 sweet_potato:300 burdock:150'),
  ...weights('玉', 'cabbage:1000 lettuce:300'),
  ...weights('株', 'chinese_cabbage:2000 broccoli:250'),
  ...weights('個', 'pumpkin:1600 taro:60 mozzarella:100'),
  ...weights('節', 'lotus_root:200'),
  ...weights('束', 'chinese_chives:100'),
  ...weights('杯', 'squid:250'),
  ...weights('缶', 'canned_tomato:400 canned_corn:120 coconut_milk:400'),
  ...weights('箱', 'curry_roux:200 stew_roux:180'),
  ...weights('パック', 'bamboo_shoot:200 shimeji:100 fresh_cream:200'),
  ...weights('小袋', 'katsuobushi:2.5'),
  ...weights(
    '袋',
    'spinach:200 komatsuna:200 shungiku:150 bean_sprouts:200 green_beans:100 edamame:200 mitsuba:40 enoki:200 shirataki:200 harusame:100 ' +
      'kiriboshi:40 hijiki:30 cilantro:20 mixed_beans:100 rice_noodle:200 seafood_mix:200 green_curry_paste:50 tom_yum_paste:50',
  ),
  // 少しだけ使うものは、量りにのらないので、さじで書く。
  ...weights('小さじ', 'butter:4 dried_wakame:1'),
  ...each('soy_sauce mirin sake vinegar salad_oil sesame_oil olive_oil mentsuyu ponzu dressing', { spoon: { size: 15, unit: 'ml' } }),
  ...each('flour katakuriko', { spoon: { size: 9, unit: 'g' } }),
  ...each('ketchup sauce mayonnaise miso', { spoon: { size: 17, unit: 'g' } }),
  ...each('pepper', { pinch: 0.5 }),
  ...each('panko', { spoon: { size: 3, unit: 'g' } }),
  ...each('parmesan', { spoon: { size: 6, unit: 'g' } }),
};
