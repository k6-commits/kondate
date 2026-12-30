// きめとく（仮）プロトタイプの型定義。
// エンジン（src/engine）、データ（src/data）、UI（src/ui）、サーバー（server）がすべてこの型を共有する。
// ここを変えるときは DESIGN.md も直すこと。

export type ISODate = string; // 'YYYY-MM-DD'（タイムゾーンなしの暦日）
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = 日曜

// ---------------------------------------------------------------------------
// マスタデータ
// ---------------------------------------------------------------------------

/** アレルゲン。特定原材料（表示義務）と、特定原材料に準ずるもの（表示推奨）。 */
export type AllergenId =
  // 特定原材料（表示義務）
  | 'shrimp' | 'crab' | 'walnut' | 'wheat' | 'buckwheat' | 'egg' | 'milk' | 'peanut' | 'cashew'
  // 特定原材料に準ずるもの（表示推奨）
  | 'almond' | 'abalone' | 'squid' | 'salmon_roe' | 'orange' | 'kiwi' | 'beef' | 'sesame' | 'salmon'
  | 'mackerel' | 'soy' | 'chicken' | 'banana' | 'pistachio' | 'pork' | 'macadamia' | 'peach' | 'yam' | 'apple' | 'gelatin';

export interface AllergenInfo {
  id: AllergenId;
  name: string; // 表示名（例：'卵'）
  mandatory: boolean; // 表示義務があるか
  note?: string; // 例：カシューナッツの経過措置
}

/** 売り場。買い物リストはこの順に並べる（AISLE_ORDER）。 */
export type Aisle =
  | 'produce' // 野菜・果物
  | 'meat' // 肉
  | 'fish' // 魚
  | 'dairy_egg' // 卵・乳製品
  | 'tofu' // 豆腐・練り物・大豆製品
  | 'dry' // 乾物・缶詰
  | 'seasoning' // 調味料
  | 'frozen' // 冷凍食品
  | 'deli' // 惣菜
  | 'staple' // 主食（米・パン・麺）
  | 'other';

export const AISLE_ORDER: Aisle[] = [
  'produce', 'meat', 'fish', 'dairy_egg', 'tofu', 'dry', 'seasoning', 'frozen', 'deli', 'staple', 'other',
];

export const AISLE_LABEL: Record<Aisle, string> = {
  produce: '野菜・果物', meat: '肉', fish: '魚', dairy_egg: '卵・乳製品', tofu: '豆腐・大豆製品',
  dry: '乾物・缶詰', seasoning: '調味料', frozen: '冷凍食品', deli: '惣菜', staple: '主食', other: 'その他',
};

/** レシピ上の分量の単位。DishIngredient.amount はこの単位で書く。 */
export type Unit = 'g' | 'ml' | 'piece' | 'sheet' | 'pack' | 'bag' | 'block' | 'tbsp' | 'tsp';

export const UNIT_LABEL: Record<Unit, string> = {
  g: 'g', ml: 'ml', piece: '個', sheet: '枚', pack: 'パック', bag: '袋', block: '丁', tbsp: '大さじ', tsp: '小さじ',
};

/** 買いやすさ：near＝近所のスーパー、large＝大きめの店（品ぞろえのよいスーパー・輸入食品の店）、online＝通販。 */
export type Access = 'near' | 'large' | 'online';
export const ACCESS_LABEL: Record<Access, string> = { near: '近所のスーパー', large: '大きめの店', online: '通販' };

export type IngredientKind =
  | 'chicken' | 'pork' | 'beef' | 'ground' | 'fish' | 'seafood' | 'egg' | 'tofu'
  | 'vegetable' | 'mushroom' | 'seaweed' | 'dairy' | 'grain' | 'noodle' | 'seasoning'
  | 'processed' | 'fruit' | 'other';

/** 栄養の量（国の食品成分表から。data/nutrition）。veg は野菜の重さ（いも・きのこ・海藻は入れない）。 */
export interface Nutrients {
  kcal: number;
  /** たんぱく質 g */
  protein: number;
  /** 脂質 g */
  fat: number;
  /** 炭水化物 g（食物繊維も入れた量） */
  carb: number;
  /** 食物繊維 g */
  fiber: number;
  /** 食塩 g */
  salt: number;
  /** 野菜 g */
  veg: number;
}
/** per（食材の unit での量）あたりの栄養。 */
export interface Nutrition extends Nutrients {
  per: number;
}

export interface Ingredient {
  id: string; // 'chicken_thigh'
  name: string; // '鶏もも肉'
  aliases: string[]; // 話し言葉の照合用（'鶏もも', 'とりもも', 'もも肉'）
  kind: IngredientKind;
  aisle: Aisle;
  unit: Unit;
  /** 買うときの単位。size は unit での量。未設定なら量をそのまま表示する。 */
  pack?: { size: number; label: string }; // 例：{ size: 300, label: '1パック（約300g）' }
  /** 冷蔵で、買ってから調理までに置いてよい日数（控えめに）。 */
  shelfLifeDays: number;
  freezable: boolean;
  /** 常備品（調味料など）。買い物リストには載せず「家にあるか確認」に出す。 */
  pantry: boolean;
  /** 含まれるアレルゲン。派生原材料も含める（例：醤油 → wheat, soy）。 */
  allergens: AllergenId[];
  /** 値段の目安（買い物リストの合計と、予算に合わせた献立に使う）。ない食材は数えない。 */
  price?: Price;
  /** 栄養（標準の食材には、すべてある。data/nutrition）。 */
  nutrition?: Nutrition;
  /** 銘柄で原材料が変わる加工品（ルウ、ドレッシング、冷凍食品など）。除外の判定は「要確認」になる。 */
  uncertain: boolean;
  seasonMonths?: number[]; // 旬（1〜12）
  /** 特売などで置き換えられる食材の id（例：鶏もも ↔ 鶏むね）。 */
  substitutes?: string[];
  /**
   * 総称（「鶏肉」「豚肉」「きのこ」など）。特売・在庫の書き込み（「鶏肉が安い」）で、この食材を代表として当てるときだけ使う。
   * 除外の判定・検索には使わない（総称で1つの食材だけを除外してしまわないように）。
   */
  genericAliases?: string[];
  /**
   * 冷凍した物の戻し方。'fridge'（既定）：前日の夜に冷蔵室へ移して解凍。'from_frozen'：凍ったまま加熱する（貝・冷凍野菜・きのこ・惣菜など）。
   */
  thaw?: 'fridge' | 'from_frozen';
  /** 買いやすさ（ないものは near＝近所のスーパーで買える）。 */
  access?: Access;
  /** 数え方（「切れ」「本」「玉」など）。作り方の量に使う。なければ unit の表示（個・枚・丁）。 */
  counter?: string;
  /** 半分や1/4に分けずに使うもの（魚の切り身・卵・皮など）。作り方の量を整数で書く。 */
  whole?: boolean;
  /** 数え方1つ分の重さ（g・ml。g や ml で量る食材だけ）。作り方の量に「約1/4玉」と添える。 */
  per?: number;
  /** 大さじ1の重さ（さじで量る食材だけ）。作り方で大さじ5以上になるとき、「約100ml」「約100g」と添える。 */
  spoon?: { size: number; unit: 'g' | 'ml' };
  /** 小さじでこれより少なければ「少々」と書く（既定 1/6。こしょうは、少しの量を量らないので 1/2）。 */
  pinch?: number;
  /** 辛みのもと。作り方では、子どもの分を取り分けてから入れるので、量は大人の分だけにする。 */
  hot?: true;
  /** 常備品のうち、家にないことが多い物（ナンプラー・豆板醤など）。「いまある物で作る」で、使うことを料理の札に書く。 */
  rare?: true;
}

/**
 * raku = ラク日用（冷凍食品・惣菜・5分メニュー）。
 * breakfast・bento・lunch は夕食の献立には使わない「ほかの食事」（朝ごはん・お弁当・家で食べるお昼）。料理マスタとは別の
 * Catalog.extras に置き、夕食の献立・トークの読み取りには出さない。
 */
export type DishRole = 'main' | 'side' | 'soup' | 'raku' | 'breakfast' | 'bento' | 'lunch';
export type Protein = 'chicken' | 'pork' | 'beef' | 'ground' | 'fish' | 'seafood' | 'egg' | 'tofu' | 'none';
/**
 * 和・洋・中・韓国・イタリアン・タイ・ベトナム・インド・ほかのアジア（インドネシア・フィリピンなど）・メキシカン・その他。
 * 前の版の「エスニック」（eth）は、タイ（th）・ベトナム（vn）・インド（in）と、ほかのアジア（eth）に分けた。家族が前に選んだ
 * eth の好みは、th・vn・in を選び直すまで引き継ぐ（engine/settings.ts の cuisineLevel）。
 */
export type Genre = 'wa' | 'yo' | 'chu' | 'kr' | 'it' | 'th' | 'vn' | 'in' | 'eth' | 'mx' | 'other';
/** 家族が好みを選べる国・ジャンル（その他は選ばない。いつも出してよい）。 */
export type CuisineGenre = Exclude<Genre, 'other'>;
export const CUISINE_GENRES: readonly CuisineGenre[] = ['wa', 'yo', 'chu', 'kr', 'it', 'th', 'vn', 'in', 'eth', 'mx'];
/** 画面に出すジャンルの名前。 */
export const CUISINE_LABEL: Record<CuisineGenre, string> = {
  wa: '和食', yo: '洋食', chu: '中華', kr: '韓国', it: 'イタリアン', th: 'タイ', vn: 'ベトナム', in: 'インド', eth: 'ほかのアジア', mx: 'メキシカン',
};
/** 「国をえらぶ」で選べる国。id は料理の genre と同じ（中国＝chu）。並びは画面の並び。 */
export type CountryId = Extract<CuisineGenre, 'chu' | 'kr' | 'it' | 'th' | 'mx' | 'in' | 'vn'>;
export const COUNTRIES: readonly CountryId[] = ['chu', 'kr', 'it', 'th', 'mx', 'in', 'vn'];
export const COUNTRY_LABEL: Record<CountryId, string> = {
  chu: '中国', kr: '韓国', it: 'イタリア', th: 'タイ', mx: 'メキシコ', in: 'インド', vn: 'ベトナム',
};
/** 国の日の数：週に1日・週に2日・1週間ぜんぶ（7）。 */
export type WorldDays = 1 | 2 | 7;
/** よく出す（週に何回も）・ときどき（週に1回まで）・出さない。 */
export type CuisineLevel = 'often' | 'sometimes' | 'never';
/** 辛さ：mild＝辛い料理は出さない／normal＝子どもがいれば控えめ（既定）／hot＝辛いのも好き。 */
export type SpiceLevel = 'mild' | 'normal' | 'hot';
/** 献立を作る食事：夕食だけ／夕食とお弁当（昼）／朝・昼・夕。 */
export type MealsScope = 'dinner' | 'dinner_bento' | 'three';
/** 朝ごはんの主食：ごはん／パン／日替わり。 */
export type BreakfastStyle = 'rice' | 'bread' | 'mix';
/** 朝・昼・夕のときの昼：お弁当／家で食べる。 */
export type LunchStyle = 'bento' | 'home';
/** 値段の目安：per（食材の unit での量）あたり yen 円（税込み・全国の平均くらい）。 */
export interface Price {
  yen: number;
  per: number;
}

export const PROTEIN_LABEL: Record<Protein, string> = {
  chicken: '鶏肉', pork: '豚肉', beef: '牛肉', ground: 'ひき肉', fish: '魚', seafood: '魚介', egg: '卵', tofu: '豆腐・大豆', none: 'なし',
};
export const GENRE_LABEL: Record<Genre, string> = {
  wa: '和', yo: '洋', chu: '中', kr: '韓国', it: 'イタリアン', th: 'タイ', vn: 'ベトナム', in: 'インド', eth: 'エスニック', mx: 'メキシカン', other: 'その他',
};

export interface DishIngredient {
  ingredientId: string;
  amount: number; // 大人1人分。単位は Ingredient.unit
  /** なくても作れる物（薬味・添え野菜など。data/swaps.ts）。「いまある物で作る」で、家になければ入れずに作る。 */
  optional?: true;
  /** 代わりに使える食材と、その量（大人1人分。data/swaps.ts）。「いまある物で作る」で、家にあれば代わりに使う。 */
  instead?: SubstituteUse[];
  /** 口に入る割合（揚げ油・ゆで湯の塩・塩もみの塩のように、残る物だけ。既定 1。data/nutrition/eaten.ts）。栄養の計算だけに使う。 */
  eaten?: number;
}

/** 代わりに使える食材。 */
export interface SubstituteUse {
  ingredientId: string;
  /** 大人1人分の量（代わりの食材の unit で）。 */
  amount: number;
  /** 手順の文の言いかえ（食材の名前を替えたあとの文で。「石づきを取ってほぐし」→「手でほぐし」など、下ごしらえが違う物だけ）。 */
  say?: (readonly [from: string, to: string])[];
}

export interface Dish {
  id: string;
  name: string;
  role: DishRole;
  protein: Protein;
  genre: Genre;
  minutes: number; // 調理時間の目安
  ingredients: DishIngredient[];
  seasonMonths?: number[]; // 設定があれば、その月だけ提案する
  kidFriendly: boolean;
  spicy: boolean;
  tags: string[];
  sourceUrl?: string; // 作り方の出典（任意）
  custom?: boolean; // 家庭が自由入力した定番（材料がわからないことがある）
  /**
   * あとから足した世界の料理（data/world.ts）。国の料理をまだ選んでいない世帯（前からの記録・LINE の世帯）の献立には
   * 出さない（前から使っている家族の献立を変えないため）。家族が名前を挙げて頼んだときと、定番に選んだときは出す。
   */
  world?: boolean;
  /** その日だけ材料を替えた料理（PlannedMeal.swaps。engine/context.ts の withMealSwaps が作る）。「うちの材料メモ」より、この材料を使う。 */
  adjusted?: true;
  /** ごはんを混ぜて作る料理（チャーハン・リゾット）。ごはんの量だけを、1人ずつ変えられない。 */
  mixedRice?: true;
}

/** 献立のほかに、食べた物として手早く選ぶ食べ物（外で食べた物・間食など。data/quick.ts）。1人分の栄養。 */
export interface QuickFood extends Nutrients {
  id: string;
  /** 絵に添える短い名前。 */
  name: string;
  /** 選べる食事。 */
  slots: readonly EatSlot[];
  /** この年齢の人だけに出す（お酒・給食）。 */
  ages?: readonly [from: number, to: number];
  /** 1日の量に対する割合で決まる物（給食＝3分の1）。kcal ほかの値は、この割合に合わせて直す。 */
  share?: number;
  /** 食事に足す物（サラダ・飲み物・デザート・お酒）。これを選んでも、献立は「食べない」にならない。 */
  side?: true;
}

/** 作り方の1手順（data/recipes）。 */
export interface RecipeStep {
  /** すること（「〜する」の形で、短く）。使う材料は、名前をはっきり書く。 */
  text: string;
  /** この手順で使う材料。share はその料理で使う量のうちの割合（分けて使うとき。既定1）。 */
  use: { ingredientId: string; share: number }[];
  /** 火にかける・待つ時間（分）。あれば、料理モードでタイマーを出す。 */
  minutes?: number;
  /** 使う水の量（大人1人分の ml）。 */
  water?: number;
  /** 子どもの分のための手順（辛みを入れる前に取り分ける・ナッツをのせない、など）。子どもが食べる日だけ出す。 */
  kids?: boolean;
  /** 手順に添えるひとこと（火の通りの確かめ方・代わりの物など）。 */
  tip?: string;
  /** 子どもが食べる日だけ添えるひとこと（骨を取る・卵にしっかり火を通す、など）。 */
  kidTip?: string;
}

export interface Catalog {
  dishes: Dish[];
  ingredients: Ingredient[];
  allergens: AllergenInfo[];
  dishById: Map<string, Dish>;
  ingredientById: Map<string, Ingredient>;
  /** 夕食のほかの食事（role が breakfast・bento・lunch）。夕食の献立・読み取りには使わない。 */
  extras: Dish[];
  extraById: Map<string, Dish>;
  /** 作り方（料理の id → 手順）。家族が自由に書いた定番など、ない料理もある。 */
  recipes: ReadonlyMap<string, RecipeStep[]>;
  /** 手早く選ぶ食べ物（体に合わせる画面の「食べた物」）。 */
  quick: ReadonlyMap<string, QuickFood>;
}

// ---------------------------------------------------------------------------
// 世帯
// ---------------------------------------------------------------------------

export type AgeBand = 'adult' | 'teen' | 'child' | 'preschool' | 'infant';

export const AGE_BAND_LABEL: Record<AgeBand, string> = {
  adult: '大人', teen: '中高生', child: '小学生', preschool: '幼児（1〜5歳）', infant: '乳児（1歳未満）',
};

/** 1人分に対する量の重み。乳児は献立の「食べる人」に含めない（0）。 */
export const SERVING_WEIGHT: Record<AgeBand, number> = {
  adult: 1, teen: 1, child: 0.7, preschool: 0.5, infant: 0,
};

export type Exclusion =
  | { type: 'allergen'; id: AllergenId; severe?: boolean } // severe = アナフィラキシーの経験など（MVPの対象外）
  | { type: 'ingredient'; id: string } // 食材マスタの id
  | { type: 'text'; text: string }; // マスタにない語。食材名・別名に含まれていれば除外する

export interface Member {
  id: string;
  nickname: string;
  ageBand: AgeBand;
  role?: 'parent' | 'partner' | 'child' | 'other'; // 「夫」「妻」などの照合に使う
  exclusions: Exclusion[];
  /** 体に合わせる（パーソナル）。決めた人だけにある。ない人の量は、これまでどおり SERVING_WEIGHT。 */
  body?: Body;
}

// ---- 体に合わせる（パーソナル。engine/body.ts・plate.ts・intake.ts） ----
// 体のこと・食べた記録は、この端末の中だけに置く（AI・LINE・試用の記録には渡さない）。

export type Sex = 'female' | 'male';
/** 動く量：low＝座っていることが多い／normal＝立つ・歩くもある／high＝よく動く（食事摂取基準の「身体活動レベル」）。 */
export type Activity = 'low' | 'normal' | 'high';
/** 目的：keep＝いまのまま／slim＝ダイエット／build＝筋トレ／health＝健康（塩分・野菜・食物繊維）。 */
export type Goal = 'keep' | 'slim' | 'build' | 'health';
/** 妊娠中（初期・中期・後期）・授乳中。 */
export type Care = 'early' | 'mid' | 'late' | 'nursing';
/** 1日のうち、食べる時間の長さ（時間）。 */
export type EatHours = 8 | 10 | 12;
/** 食べる時間（start 時から hours 時間のあいだに食べる）。 */
export interface EatWindow {
  start: number;
  hours: EatHours;
}
/** 1日の食事の枠。dinner は、ふだんは献立の夕食。 */
export type EatSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner';
/**
 * 食べた物：foods は data/quick.ts の食べ物の id（'plan'＝きめとくの献立の朝ごはん・お弁当・お昼・夕食）。空なら、食べていない。
 * size：s＝少なめ、l＝多め（なければ、ふつう）。
 */
export interface Eaten {
  foods: string[];
  size?: 's' | 'l';
  /** いつもの物（Body.usual）だけ：この日から当てはめる。ないときは、日を決めずに当てはめる。 */
  from?: ISODate;
}
export interface WeightRecord {
  date: ISODate;
  kg: number;
}
export interface Body {
  sex: Sex;
  /** いまの年齢。ageOn から1年たつごとに、advanceDay が1つ足す。 */
  age: number;
  ageOn: ISODate;
  heightCm: number;
  weightKg: number;
  activity: Activity;
  /** 身長と体重を、最後に確かめた日（18歳より下の人だけ。育つので、しばらくたったら、しるしを出す）。 */
  sizeOn?: ISODate;
  goal: Goal;
  /** ダイエットをはじめたときの体重（めやすの線のもと）。 */
  slimKg?: number;
  /** 「はじめる前に」を確かめた（薬・持病・摂食障害は、あてはまらない）。 */
  checked?: true;
  /** 食べる時間（ファスティング）。ないときは、決めていない。 */
  window?: EatWindow;
  /** 朝を食べる人・食べない人に変わった日（古い順）。過ぎた日の量は、その日の形で数える。 */
  breakfastTurns?: ISODate[];
  care?: Care;
  /** 妊娠・授乳の時期を、選んだ（確かめた）日。しばらくたったら、もう一度聞く。 */
  careOn?: ISODate;
  /** いつもの朝・昼・間食（決めた日から）。決めていない枠は、ない。 */
  usual?: Partial<Record<EatSlot, Eaten>>;
  /** いつもとちがった日の、食べた物。 */
  log?: Record<ISODate, Partial<Record<EatSlot, Eaten>>>;
  /** 夕食のごはんの好み（計算した量に対する倍率。既定 1）。 */
  rice?: number;
  /** 数字（kcal・体重）を出さない。 */
  quiet?: true;
  /** 体重の記録（古い順）。 */
  weights?: WeightRecord[];
}

export interface FavoriteDish {
  dishId: string;
  note?: string;
  overrides?: DishIngredient[]; // うちの材料メモ（設定があれば dish.ingredients の代わりに使う）
}

/** 国の日（「国をえらぶ」で決める）。その日の主菜は、選んだ国の料理にする。 */
export interface WorldSettings {
  /** 食べたい国。空なら「おまかせ」（きめとくが、まだ作っていない国から順に選ぶ）。 */
  countries: CountryId[];
  /** 国の日の数（1週間に）。 */
  days: WorldDays;
  /** 材料を買うお店：near＝近所のスーパーで買える料理だけ（はじめの設定）、large＝大きめの店の材料を使う料理も。 */
  access: 'near' | 'large';
}

export interface HouseholdSettings {
  plan: 'free' | 'paid'; // 有料版：担当者への配信（プロトタイプでは配信メッセージの表示で再現）
  dinnerWeekdays: Weekday[]; // 献立を作る曜日（既定は月〜金）
  shoppingWeekdays: Weekday[]; // 買い物の曜日（複数可）
  rakuPerWeek: number; // ラク日の数（既定1）
  newPerWeek: number; // 新しい料理の数（既定1、最大2）
  sidePolicy: 'side_or_soup' | 'side_and_soup' | 'main_only';
  maxMinutes: Partial<Record<Weekday, number>>; // 曜日ごとの調理時間の上限（任意）
  allowUncertainWithExclusions: boolean; // 除外食材のある世帯で「要確認」の料理を出すか（既定 false）
  // ---- ここから下は、あとから足した設定（ない記録もあるので、読むときは engine/settings.ts の関数を使う） ----
  /** 国・ジャンルごとの好み。ないジャンルは既定（DEFAULT_CUISINES）。 */
  cuisines?: Partial<Record<CuisineGenre, CuisineLevel>>;
  /** 辛さ（既定 normal）。 */
  spice?: SpiceLevel;
  /** 献立を作る食事（既定 dinner）。 */
  meals?: MealsScope;
  /** 朝ごはんの主食（meals が three のとき。既定 mix）。 */
  breakfastStyle?: BreakfastStyle;
  /** 昼の食べ方（meals が three のとき。既定 bento）。dinner_bento は、いつもお弁当。 */
  lunchStyle?: LunchStyle;
  /** お昼（お弁当・家の昼）を食べる人数（既定1。1〜6）。 */
  lunchCount?: number;
  /** 1週間の食費の目安（円）。ない・null は目安なし。 */
  weeklyBudget?: number | null;
  /** 国の日（世界の料理）。ないときは、国の日を作らない（前からの家族の献立を変えない）。 */
  world?: WorldSettings;
}

export interface Household {
  id: string;
  members: Member[];
  favorites: FavoriteDish[];
  customDishes: Dish[]; // マスタにない定番
  settings: HouseholdSettings;
  createdAt: ISODate;
}

// ---------------------------------------------------------------------------
// 献立・記録・在庫・買い物
// ---------------------------------------------------------------------------

export type MealStatus = 'planned' | 'cooked' | 'skipped' | 'unconfirmed';

/** その日の献立で、材料を替えたもの（「いまある物で作る」で決める）。 */
export interface MealSwap {
  dishId: string;
  /** もとの材料。 */
  from: string;
  /** 代わりの材料と、大人1人分の量。null なら、入れずに作る。 */
  to: { ingredientId: string; amount: number } | null;
}

export interface PlannedMeal {
  date: ISODate;
  dishIds: string[]; // 通常：[主菜, 副菜/汁物...]。ラク日：[ラク日用の料理...]
  kind: 'normal' | 'raku';
  servings: number; // SERVING_WEIGHT の合計（欠席者を除く）
  absentMemberIds: string[];
  reasons: string[]; // 一言の理由（コードで作る）
  warnings: string[]; // 「要確認」などの注意
  notes: string[]; // 「鶏ももは買ったら冷凍」など
  status: MealStatus;
  newDishIds: string[]; // この世帯にとって新しい料理
  changedBy?: 'user' | 'replan' | 'sale' | 'absence';
  /** 国の日（世界の料理）なら、その国。主菜がその国の料理でなくなったら外す。 */
  country?: CountryId;
  /** 材料を替えて作る・入れずに作る物（「いまある物で作る」で選んだ日）。料理を替えたら、その料理の分は消える。 */
  swaps?: MealSwap[];
  /**
   * その日が終わったとき（advanceDay で日付を進めたとき）の除外の確認：そのときの献立（dishIds）と、その日に食べる家族の
   * 除外に当たる料理の数（excluded）。試用の記録（trialReport）の「除外の違反」は、過ぎた日をこれで数える（あとから家族や
   * 除外を足しても、足す前に過ぎた日を違反にしない）。献立がそのあと変わっていれば使わない。前の版の状態にはない。
   */
  safetyAtDayEnd?: { dishIds: string[]; excluded: number };
}

export type Reaction = 'great' | 'ok' | 'meh'; // ◎○△

export interface MealRecord {
  date: ISODate;
  dishIds: string[];
  status: 'cooked' | 'skipped';
  reactions: { memberId: string | 'household'; reaction: Reaction }[];
}

export type StockLevel = 'plenty' | 'some' | 'none';

export interface InventoryItem {
  ingredientId: string;
  level: StockLevel;
  acquiredOn: ISODate;
  frozen: boolean;
  /**
   * 家にあると聞いた日（「少しある」と、「いまある物で作る」で選んだとき）。買った日とは別で、日持ちはこれまでどおり acquiredOn から
   * 数える。これより前の夕食を、あとから「作った」と聞いても、在庫は減らさない（もう減ったあとの量を聞いているため）。
   */
  seenOn?: ISODate;
}

export interface ShoppingItem {
  ingredientId: string;
  name: string;
  aisle: Aisle;
  amount: number; // 必要量（unit）
  unit: Unit;
  packs: number | null; // pack があるときの個数
  label: string; // 表示用（例：'鶏もも肉 1パック（約300g）'）
  forDates: ISODate[]; // どの日の献立に使うか
  checked: boolean;
  notes: string[]; // '買ったら冷凍' など
  uncertain: boolean; // 要確認の加工品
  /**
   * このリストで、もう買った量（unit）。チェックしたときに記録する。
   * 買ったあとで要る量が増えたら、チェックを外して、足りない分だけを amount・packs・label にする（「さば あと1パック」）。
   */
  bought?: number;
}

export interface ShoppingList {
  date: ISODate; // 買い物の日
  items: ShoppingItem[];
  pantry: string[]; // 家にあるか確認する常備品の名前
}

// ---------------------------------------------------------------------------
// 会話（UIのトーク画面と LINE の両方で使う）
// ---------------------------------------------------------------------------

export type Action =
  | { type: 'open_week' }
  | { type: 'open_today' }
  | { type: 'open_shopping' }
  | { type: 'cooked'; date: ISODate }
  | { type: 'not_cooked'; date: ISODate }
  | { type: 'request_alternatives'; date: ISODate }
  | { type: 'choose_alternative'; date: ISODate; dishIds: string[] }
  | { type: 'today_impossible'; date: ISODate }
  | { type: 'accept_proposal'; proposalId: string }
  | { type: 'reject_proposal'; proposalId: string }
  | { type: 'react'; date: ISODate; memberId: string | 'household'; reaction: Reaction }
  | { type: 'check_item'; shoppingDate: ISODate; ingredientId: string; checked: boolean }
  /**
   * keepSafe：家族の変更（アレルギー・年齢・人の追加や削除）のとき。今の家族でも出せる日は残し、出せなくなった日だけを作り直す
   * （人数・注意・買い物リストは直す）。なければ、自分で替えた日・特売で替えた日だけを残して作り直す（献立の曜日やラク日の数を変えたとき）。
   */
  | { type: 'regenerate_week'; weekStart: ISODate; keepSafe?: boolean }
  /** 週末の質問（その週の夕食で、自分で献立を考えた日は何日か）への答え。state.checkins に記録する。 */
  | { type: 'weekly_checkin'; weekStart: ISODate; thoughtDays: number }
  /** この料理を、これからの献立の合う日に入れる（料理パスポートの［献立に入れる］）。 */
  | { type: 'plan_dish'; dishId: string };

export interface ActionButton {
  label: string;
  action: Action;
}

export type Card =
  | { kind: 'week'; weekStart: ISODate } // その週の献立一覧
  | { kind: 'meal'; date: ISODate } // 1日の献立
  | { kind: 'shopping'; date: ISODate } // 買い物リスト
  | { kind: 'alternatives'; date: ISODate; options: string[][] } // 差し替えの候補
  | { kind: 'summary'; weekStart: ISODate } // 週の振り返り
  | { kind: 'notice'; level: 'info' | 'warning'; lines: string[] };

export interface ChatMessage {
  id: string;
  from: 'user' | 'bot';
  text: string;
  at: string; // ISO 日時
  card?: Card;
  actions?: ActionButton[];
  /** 有料版の配信（push）として送ったもの。無料版では作らない。 */
  push?: boolean;
  /**
   * 利用者の発言のうち、ボタンを押して入ったもの（押したボタンの文言。書き込みではない）。applyAction が付ける。
   * 試用の記録（trialReport）は、これのない利用者の発言だけを「トークの書き込み」に数える。
   */
  tap?: boolean;
}

export interface Proposal {
  id: string;
  /** alternative：「別のに」で案が1つだけのとき（［替える］［そのまま］で選ぶ）。 */
  kind: 'sale_swap' | 'stock_swap' | 'request' | 'alternative';
  date: ISODate;
  fromDishIds: string[];
  toDishIds: string[];
  text: string;
}

/**
 * 話し言葉の解釈結果。ルールベースの parseMessage と、サーバーの LLM の両方がこの形を返す。
 * 任意の欄（?）は、なくても動く（LLM は使わなくてよい）。
 */
export type ParsedCommand =
  | { type: 'show_week' }
  /**
   * date：今日以外の日の献立を聞かれた（「明日の夕飯なに？」）。
   * dishId：料理で聞かれた（「麻婆豆腐の作り方」）。その料理の日の献立を見せる。dishIds：名前の近い料理（「カレーの作り方」→ キーマカレー）。
   */
  | { type: 'show_today'; date?: ISODate; dishId?: string; dishIds?: string[] }
  /** date：その日の買い物を聞かれた（「明日何買えばいい？」）。 */
  | { type: 'show_shopping'; date?: ISODate }
  | { type: 'today_impossible' }
  /** dishId：「キーマカレー飽きた」のように料理で指したとき（date がなければ、その料理の日を探す）。 */
  | { type: 'want_alternatives'; date?: ISODate; dishId?: string }
  /**
   * memberRef：ニックネームか「夫」「妻」など（空なら「誰がいないか」を聞き返す）。
   * cancel：欠席の取り消し（「木曜ははるといる」「お泊まりなくなった」）。
   * tentative：まだ欠席と決まっていない（献立は変えずに、決まったときの送り方を返す）。
   *   'late'：遅くなるだけ（「水曜ははるとが塾」「パパは残業」。あとで家で食べることが多いので、人数も除外もそのまま）。
   *   'maybe'：予定が決まっていない（「明日パパ飲み会かも」）。
   */
  | { type: 'absence'; date: ISODate; memberRef: string; cancel?: boolean; tentative?: 'late' | 'maybe' }
  | { type: 'sale'; ingredientId: string }
  /** question：在庫を聞かれた（「卵って切れてる？」）。状態は変えずに答える。 */
  | { type: 'out_of_stock'; ingredientId: string; question?: boolean }
  /** question：在庫を聞かれた・頼まれた（「豆腐あったっけ？」「豆腐買ってきて」）。frozen：「〇〇冷凍した」。 */
  | { type: 'have'; ingredientId: string; question?: boolean; frozen?: boolean }
  /**
   * ingredientId：食材を名指ししたリクエスト（「明日はさばがいい」）。その食材を使う主菜を先に探す。
   * dishIds：あいまいな言い方（「塩焼きがいい」「肉がいい」）で当たる料理の候補。候補から選んでもらう。
   */
  | { type: 'request'; date?: ISODate; dishId?: string; protein?: Protein; genre?: Genre; ingredientId?: string; dishIds?: string[] }
  | { type: 'help' }
  /**
   * vague：日を決められない時期（「来週」「月末」「お盆」など）だけを書いた、日で決まる用件（欠席・取り消し・「無理」）。
   * 今日のことにせず、日付か曜日で送ってもらう（absence：欠席、other：取り消し・「無理」）。ルールベースの parseMessage だけが付ける。
   */
  | { type: 'unknown'; text: string; vague?: 'absence' | 'other' };

export interface ParseContext {
  today: ISODate;
  members: Member[];
  catalog: Catalog;
  /** 書き込んだ人（member の id。画面の「送る人」）。人を書かない「明日飲み会」「今日はいらない」を、この人の欠席として読む。 */
  senderId?: string;
}

// ---------------------------------------------------------------------------
// アプリ全体の状態（JSON でそのまま保存できること）
// ---------------------------------------------------------------------------

export interface AppState {
  version: 1;
  today: ISODate; // プロトタイプでは「翌日へ進む」で動かせる（画面の試用モードでは、本物の日付に合わせて進める）
  household: Household;
  meals: PlannedMeal[]; // 日付順。今週と、作ってあれば来週
  history: MealRecord[];
  inventory: InventoryItem[];
  shopping: ShoppingList[];
  chat: ChatMessage[];
  proposals: Proposal[];
  seq: number; // id の採番
  /** 週末の質問の答え（週ごとに1つ。答え直したら置き換える）。前の版の状態にはないので、ないときは空とみなす。 */
  checkins?: WeeklyCheckin[];
  /** 「今週のおすすめ」で前に選んだ答え（読むときは osusume.ts の osusumeMemory を使う。決めたことがなければ、ない）。 */
  osusume?: OsusumeMemory;
}

/** 「今週のおすすめ」の案の種類：世界めぐりの週・節約の週・早く作れる週。 */
export type OsusumeTheme = 'world' | 'save' | 'quick';

/**
 * 「今週のおすすめ」で決めたときの答え（次に開いたとき、はじめから入れておく）。
 * 予算・作る時間・献立を作る曜日は、家族の設定（settings）に入れるので、ここには入れない。
 */
export interface OsusumeMemory {
  /** 選んだ国（空なら、おまかせ）。 */
  countries: CountryId[];
  /** 選んだ案。 */
  theme?: OsusumeTheme;
}

/**
 * 週末の質問（北極星）の答え：その週の夕食で、自分で献立を考えた日の数。
 * 質問は、その週の最後の献立の日の翌日に advanceDay が1回だけ出す（src/engine/checkin.ts）。
 */
export interface WeeklyCheckin {
  weekStart: ISODate; // その週の月曜
  plannedDays: number; // 聞いたときの、その週の献立の日（料理のある日。みんな外で食べる日を除く。weeklySummary の plannedDays と同じ数え方）
  thoughtDays: number; // 自分で献立を考えた日（0〜plannedDays）
  answeredOn: ISODate; // 答えた日（state.today）
}

export interface StepResult {
  state: AppState;
  replies: ChatMessage[]; // 新しく追加した bot のメッセージ（state.chat にも追加済み）
}

/** 初回の質問の答え。 */
export interface OnboardingInput {
  members: Omit<Member, 'id'>[];
  shoppingWeekdays: Weekday[];
  favoriteDishIds: string[];
  customFavoriteNames: string[]; // マスタにない料理名
  plan: 'free' | 'paid';
  /** 初回設定で選んだ、あとから足した設定（国の料理・辛さ・食事・予算など）。ないものは既定。 */
  extras?: Partial<
    Pick<HouseholdSettings, 'cuisines' | 'spice' | 'meals' | 'breakfastStyle' | 'lunchStyle' | 'lunchCount' | 'weeklyBudget' | 'maxMinutes'>
  >;
}

export interface SafetyResult {
  status: 'ok' | 'excluded' | 'uncertain';
  hits: { ingredientId: string; reason: string }[]; // 例：{ ingredientId: 'soy_sauce', reason: '小麦（派生原材料）' }
}

export interface Notice {
  level: 'info' | 'warning';
  text: string;
}

export interface WeeklySummary {
  weekStart: ISODate;
  plannedDays: number;
  decidedWithoutThinking: number; // 提案のまま、または差し替えで作った日
  skippedOrImpossible: number;
  topDishIds: string[]; // ◎の多かった料理
  usedUpIngredientIds: string[];
  /** 過ぎた献立日のうち、「作った」「作らなかった」の記録がない日（分からない日。0日とは数えない）。 */
  unconfirmedDays?: number;
  /** 週末の質問の答え（その週の答えがあるときだけ）。plannedDays は聞いたときの日数（みんな外で食べた日を除く）。 */
  checkin?: { plannedDays: number; thoughtDays: number };
}
