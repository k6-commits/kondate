// 使う量のうち、口に入る割合（栄養の計算だけに使う。買い物と作り方の量は変えない）。ここにない材料は、ぜんぶ食べる。
//
// - 揚げ物の油：衣と材料が吸う分だけ。成分表の「揚げ物等における給油量」（材料100gあたり、増える脂質 g）から。
//   とんかつ（ロース）13.4、あじフライ 16.6、天ぷらのえび 9.9〜魚のフライ 13.8、春巻きの皮 33.8、天ぷらのさつまいも 6.2。
//   皮つきの鶏もものから揚げは、肉の脂が出るので増えない（−0.7）。
// - 塩もみの塩：水気をしぼると、およそ半分が残る。
// - スパゲッティをゆでる湯の塩：ほとんどが湯に残る（めんが吸う水の分だけ、2割くらい）。
// - 鍋・つけつゆ・煮魚の汁：飲まずに残る分を引く（見当）。
const SQUEEZED = 0.5;
const POT = 0.7;

export const EATEN: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  // 揚げ物
  karaage: { salad_oil: 0 },
  bento_shio_karaage: { salad_oil: 0, salt: 0.8 },
  tonkatsu: { salad_oil: 0.65 }, // 120g × 13.4% ＝ 16g（使うのは 24g）
  aji_fry: { salad_oil: 0.4 }, // 54g × 16.6% ＝ 9g
  ebi_fry: { salad_oil: 0.5 }, // 100g × 約12% ＝ 12g
  cha_gio: { salad_oil: 0.55 }, // 皮 39g × 33.8% ＝ 13g
  daigaku_imo: { salad_oil: 0.4 }, // 70g × 6.2% ＝ 4.3g（使うのは 12g。余分な油はふき取る）
  // 塩もみ
  potato_salad: { salt: SQUEEZED },
  cabbage_shiomomi: { salt: SQUEEZED },
  kyuri_wakame_sunomono: { salt: SQUEEZED },
  coleslaw: { salt: SQUEEZED },
  tataki_kyuri: { salt: SQUEEZED },
  hakusai_asazuke: { salt: SQUEEZED },
  vietnamese_namasu: { salt: SQUEEZED },
  // スパゲッティの湯の塩
  carbonara: { salt: 0.45 }, // 3分の2は湯に入れる
  cabbage_bacon_peperoncino: { salt: 0.45 },
  salmon_spinach_cream_pasta: { salt: 0.6 }, // 半分は湯に入れる
  vongole_bianco: { salt: 0.2 }, // ぜんぶ湯に入れる
  // 残る汁
  sukiyaki: { soy_sauce: POT, sugar: POT, mirin: POT, sake: POT },
  hakusai_mille_feuille: { salt: POT, dashi: POT },
  karei_nitsuke: { soy_sauce: POT, sugar: POT, mirin: POT, sake: POT },
  lunch_somen: { mentsuyu: POT },
};

/** ごはんを混ぜて作る料理（ごはんだけを、1人ずつ量って盛れない物）。 */
export const MIXED_RICE: ReadonlySet<string> = new Set([
  'omurice',
  'chicken_mushroom_risotto',
  'nasi_goreng',
  'breakfast_zosui',
  'breakfast_onigiri',
  'bento_onigiri',
  'lunch_fried_rice',
  'lunch_chicken_rice',
  'lunch_onigiri_tonjiru',
  'lunch_salmon_mazegohan',
]);
