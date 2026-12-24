// 「今週のおすすめ」で書いてもらった希望を読む：「もっとさっぱり」「魚を増やして、揚げ物は減らして」「水曜は早く作れるもの」。
// ここは言葉を読むだけ。案を直すのは osusume-ask.ts、案を作るとき・1日替えるときに思い出すのは osusume.ts。
// 照合は、ほかの読み取り（parser.ts）と同じく、normalizeJa（NFKC・カタカナ→ひらがな・空白なし）した文で行う。
import type { Catalog, Dish, Genre, Household, ISODate, Ingredient } from './types';
import { addDays, weekdayOf } from './dates';
import { ingredientsOf, isFavorite } from './context';
import { ingredientsAtLeast } from './planner';
import { COUNTRY_WORDS, GENRE_WORDS, dishesLike, foodSpans } from './parser';
import { isCurry, isFried, isGrilled, isNoodle, isPasta, isPot, isRiceBowl, isSoupy, isStewed, lightness, vegetableGrams } from './traits';
import { normalizeJa, uniq } from './util';

const n = normalizeJa;

// ---------------------------------------------------------------------------
// 型
// ---------------------------------------------------------------------------

/** 料理が希望に合うかを見るのに使うもの。 */
export interface WishKit {
  household: Household;
  catalog: Catalog;
  isNew: (dish: Dish) => boolean;
  /** 大人1人分の材料費（わからない料理は null）。 */
  costOf: (dish: Dish) => number | null;
  /** 主菜の材料費の、まん中の額。 */
  typical: number;
  /** 案の週の月（「旬の物」）。 */
  month: number;
}

/**
 * 希望の1つ（「魚の料理」「さっぱりした」）。
 * is：料理ごとに、あてはまるかどうか。ほかは、1日の全体で比べるもの（さっぱり度・野菜の量・時間・食費）。
 */
export interface Topic {
  key: string;
  kind: 'is' | 'light' | 'vegetables' | 'quick' | 'cheap';
  /** 後ろに言葉が続く形（「魚の」「さっぱりした」）。 */
  mod: string;
  /** それだけで使う形（「魚の料理」「さっぱりした料理」）。 */
  noun: string;
  /** 合うほど大きい（−1〜1。is は 0〜1 で、0.5 から上をあてはまるとみる）。 */
  fit: (dish: Dish, kit: WishKit) => number;
  /** 「なし」「抜き」のときに、あたる料理か（「しいたけ抜き」は、少しでも入る料理をすべて）。なければ fit で見る。 */
  contains?: (dish: Dish, kit: WishKit) => boolean;
  /** 副菜・汁物で足してもよい希望（「サラダを増やして」「キャベツを使って」）。 */
  side?: boolean;
  /** 「30分以内」の分。 */
  minutes?: number;
  /** アレルギーのもとになりやすい食材（「卵なし」と書いた人に、登録の案内をそえる）。 */
  allergen?: boolean;
}

export interface DayCount {
  count: number;
  more: boolean;
  max: boolean;
}

export interface AskWant {
  /** すべてに合う料理（「さっぱりした魚の料理」）。 */
  topics: Topic[];
  /** 減らす（none：1品も入れない）。 */
  less: boolean;
  none: boolean;
  /** 書いてあった日（なければ空＝どの日でも）。 */
  dates: ISODate[];
  /** 「毎日」「全部」。 */
  everyday: boolean;
  /** 「2日」「週に1回」。more は「あと1日」、max は「2日まで」「1日でいい」。 */
  days: DayCount | null;
  /** 「増やして」「もっと」「多め」（もう入っていても、さらに足す）。 */
  more: boolean;
  /** 「中心で」「たくさん」（半分より多くする）。 */
  most: boolean;
  /** 副菜（汁物）だけの話か。 */
  sideOnly: boolean;
}

/** 読めたけれど、ここではできないこと（osusume-ask.ts が、どうすればよいかを答える）。 */
export type AskTalk = 'allergy' | 'nutrition' | 'budget' | 'eatout' | 'sides' | 'meals' | 'undo' | 'fine';

export interface Ask {
  wants: AskWant[];
  /** 「別の料理に」「ほかの案がいい」。dates が空なら、全体。 */
  another: { dates: ISODate[] } | null;
  talk: AskTalk | null;
  /** 書いてあったけれど、この案にない日（「日曜」）。 */
  outside: string[];
}

// ---------------------------------------------------------------------------
// 希望の言葉
// ---------------------------------------------------------------------------

const clamp = (v: number, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, v));
const yes = (b: boolean) => (b ? 1 : 0);
const has = (dish: Dish, ...tags: string[]) => tags.some((t) => dish.tags.includes(t));
const uses = (dish: Dish, kit: WishKit, test: (ing: Ingredient) => boolean) =>
  ingredientsOf(kit.household, dish).some((di) => {
    const ing = kit.catalog.ingredientById.get(di.ingredientId);
    return !!ing && test(ing);
  });
/** その食材が、薬味ではなく、おかずになるくらい入っている。 */
const mostly = (dish: Dish, kit: WishKit, test: (ing: Ingredient) => boolean) =>
  [...ingredientsAtLeast(kit, dish, 'reason').keys()].some((id) => {
    const ing = kit.catalog.ingredientById.get(id);
    return !!ing && test(ing);
  });

const MEATS = ['chicken', 'pork', 'beef', 'ground'];

type Def = Omit<Topic, 'key' | 'kind'> & { key: string; kind?: Topic['kind']; words: (string | RegExp)[] };

const kindOf = (...kinds: Ingredient['kind'][]) => (i: Ingredient) => kinds.includes(i.kind);
const oneOf = (...ids: string[]) => (i: Ingredient) => ids.includes(i.id);

/** たんぱく源の希望。主菜のたんぱく源で見る。「なし」のときは、材料に入っている料理もすべて外す。 */
function protein(key: string, name: string, words: string[], main: (d: Dish, kit: WishKit) => boolean, inside: (i: Ingredient) => boolean, allergen = false): Def {
  return { key, mod: `${name}の`, noun: `${name}の料理`, words, fit: (d, kit) => yes(main(d, kit)), contains: (d, kit) => main(d, kit) || uses(d, kit, inside), allergen };
}

/** 料理の種類（「麺」「揚げ物」）。 */
function type(key: string, name: string, words: (string | RegExp)[], test: (d: Dish) => boolean | number, extra: Partial<Def> = {}): Def {
  return { key, mod: `${name}の`, noun: name, words, fit: (d) => Number(test(d)), ...extra };
}

const QUICK_WORDS: (string | RegExp)[] = [
  '早く', '早い', '早め', 'はやく', 'はやい', '簡単', 'かんたん', '時短', '手軽', '手早', '手間', 'パパッと', 'ぱぱっと', 'さっと作', '手抜き', 'てぬき', '忙し', 'いそがし', '面倒', 'めんどう', '疲れ',
  /すぐ(に)?(でき|作れ|つくれ|食べ)/, /楽(?!し)/, /(?<![くふ])らく(に|な|ちん|でき|め|した|が)/, /時間(が|の|を)?(かから|かけず|かけない|かか|ない)/,
];

/**
 * 希望の言葉。長い語・細かい語が勝つ（「焼き魚」は「魚」より先、「辛くない」は「辛い」より先）。
 * heavy・mild のように向きが逆の語は、向きをそろえた希望にする（「重くない」＝さっぱり）。
 */
const DEFS: Def[] = [
  {
    key: 'light', kind: 'light', mod: 'さっぱりした', noun: 'さっぱりした料理', fit: (d, k) => lightness(d, k.household, k.catalog),
    words: ['さっぱり', 'あっさり', '軽め', '軽い', '軽く', 'かるめ', 'かるい', 'ヘルシー', /胃に(優|やさ)し/, /(油|脂|あぶら)っこくな/, /重(く|たく)な/, /重すぎな/, /こってり(し(すぎ)?)?(て)?(い)?な(い|く)/],
  },
  {
    key: 'heavy', kind: 'light', mod: '食べごたえのある', noun: '食べごたえのある料理', fit: (d, k) => -lightness(d, k.household, k.catalog),
    words: ['がっつり', 'ガッツリ', 'こってり', 'ボリューム', '食べごたえ', '食べ応え', '濃いめ', '濃い味', /味(が|の)?(濃い|濃すぎ|濃く)/, 'スタミナ', /(油|脂|あぶら)っこ(い|く)/, '重い', '重め', '重たい', /お?(腹|なか)いっぱい/, '満腹'],
  },
  {
    key: 'vegetables', kind: 'vegetables', mod: '野菜の多い', noun: '野菜の多い料理', side: true,
    fit: (d, k) => clamp((vegetableGrams(d, k.household, k.catalog) - (d.role === 'main' ? 60 : 45)) / (d.role === 'main' ? 80 : 40)),
    words: ['野菜', 'やさい', 'お野菜', 'ビタミン'],
  },
  {
    key: 'quick', kind: 'quick', mod: '早く作れる', noun: '早く作れる料理', words: QUICK_WORDS,
    fit: (d) => clamp(d.role === 'main' ? (22 - d.minutes) / 10 : (9 - d.minutes) / 6),
  },
  {
    key: 'cheap', kind: 'cheap', mod: '食費の安い', noun: '食費の安い料理', words: ['安く', '安い', '安め', 'やすく', '節約', 'お金', '食費', '出費', 'コスパ', '財布', 'リーズナブル', '安上がり'],
    fit: (d, k) => clamp(-Math.log2(Math.max(k.costOf(d) ?? k.typical, 5) / (d.role === 'main' ? k.typical : 60)) / 1.2),
  },
  type('slow', 'じっくり作る料理', ['手の込んだ', '手のこんだ', 'じっくり', '本格的', /時間を(かけ|掛け)(て|た)/, 'ゆっくり作'], (d) => d.minutes >= 30 && d.role === 'main', { mod: 'じっくり作る' }),
  // たんぱく源
  protein('fish', '魚', ['魚', 'さかな', 'お魚', '焼き魚系'], (d) => d.protein === 'fish', kindOf('fish')),
  type('grilled_fish', '焼き魚', ['焼き魚', '焼魚', 'やきざかな'], (d) => d.protein === 'fish' && isGrilled(d)),
  type('stewed_fish', '煮魚', ['煮魚', '煮ざかな', 'にざかな'], (d) => d.protein === 'fish' && isStewed(d)),
  protein('sea', '魚介', ['魚介', 'シーフード', '海鮮', '海の幸'], (d) => d.protein === 'fish' || d.protein === 'seafood', kindOf('fish', 'seafood'), true),
  protein('meat', '肉', ['肉', 'お肉', 'にく', 'おにく', '肉系', '肉料理'], (d) => MEATS.includes(d.protein), kindOf('chicken', 'pork', 'beef', 'ground')),
  protein('chicken', '鶏肉', ['鶏肉', '鶏', 'とり肉', 'とりにく', '鳥肉', 'チキン'], (d, k) => d.protein === 'chicken' || (d.protein === 'ground' && mostly(d, k, oneOf('ground_chicken'))), (i) => i.kind === 'chicken' || i.id === 'ground_chicken'),
  protein('pork', '豚肉', ['豚肉', '豚', 'ぶた肉', 'ぶたにく', 'ポーク'], (d) => d.protein === 'pork', (i) => i.kind === 'pork' || i.id === 'ground_pork'),
  protein('beef', '牛肉', ['牛肉', '牛', 'ぎゅう肉', 'ぎゅうにく', 'ビーフ'], (d) => d.protein === 'beef', (i) => i.kind === 'beef' || i.id === 'ground_mixed'),
  protein('ground', 'ひき肉', ['ひき肉', '挽き肉', '挽肉', 'ひきにく', 'ミンチ', 'そぼろ'], (d) => d.protein === 'ground', kindOf('ground')),
  protein('egg', '卵', ['卵', 'たまご', '玉子', 'タマゴ', '卵料理', 'たまご料理'], (d, k) => d.protein === 'egg' || ingredientsOf(k.household, d).some((i) => i.ingredientId === 'egg' && i.amount >= 1), kindOf('egg'), true),
  protein('tofu', '豆腐', ['豆腐', 'とうふ', '豆腐料理', '大豆'], (d, k) => d.protein === 'tofu' || mostly(d, k, kindOf('tofu')), kindOf('tofu')),
  // 野菜の仲間・そのほかの材料
  { key: 'mushroom', mod: 'きのこの', noun: 'きのこの料理', side: true, words: ['きのこ', '茸'], fit: (d, k) => yes(mostly(d, k, kindOf('mushroom'))), contains: (d, k) => uses(d, k, kindOf('mushroom')) },
  { key: 'seaweed', mod: '海藻の', noun: '海藻の料理', side: true, words: ['海藻', 'かいそう'], fit: (d, k) => yes(uses(d, k, kindOf('seaweed'))) },
  { key: 'beans', mod: '豆の', noun: '豆の料理', side: true, words: ['豆料理', 'お豆', 'まめ料理', 'ビーンズ'], fit: (d, k) => yes(mostly(d, k, oneOf('mixed_beans', 'edamame', 'natto'))) },
  { key: 'cheese', mod: 'チーズの', noun: 'チーズの料理', side: true, words: ['チーズ'], fit: (d, k) => yes(uses(d, k, oneOf('cheese_pizza', 'cheese_slice', 'parmesan', 'mozzarella'))), allergen: true },
  // 料理の種類
  type('noodle', '麺の料理', ['麺', 'めん類', '麺類', 'ヌードル', 'ラーメン'], isNoodle, { mod: '麺の' }),
  type('pasta', 'パスタ', ['パスタ', 'スパゲッティ', 'スパゲティ', 'スパゲティー'], isPasta),
  type('bowl', '丼', ['丼', 'どんぶり', '丼もの', '丼物'], (d) => (d.tags.includes('丼') ? 1 : isRiceBowl(d) ? 0.5 : 0)),
  type('rice', 'ごはんもの', ['ご飯もの', 'ごはんもの', 'ご飯物', 'ワンプレート', '炊き込み', 'チャーハン', '炒飯'], (d) => isRiceBowl(d) || d.tags.includes('ワンプレート')),
  type('pot', '鍋', ['鍋', 'お鍋', '鍋料理', '鍋もの', '鍋物', 'なべ料理'], isPot),
  type('soup', 'スープや汁物', ['スープ', '汁物', '汁もの', '味噌汁', 'みそ汁', 'お味噌汁', 'お吸い物', 'すまし汁', 'おみそ汁'], isSoupy, { side: true, mod: 'スープの' }),
  type('fried', '揚げ物', ['揚げ物', '揚げもの', 'あげもの', '揚物', '天ぷら', 'てんぷら', '揚げた', /フライ(?!パン)/], isFried),
  type('curry', 'カレー', ['カレー', 'カレーライス'], isCurry),
  type('stew', '煮物や煮込み', ['煮物', '煮もの', 'にもの', '煮込み', '煮込んだ', '煮た'], isStewed, { mod: '煮込んだ' }),
  type('stirfry', '炒め物', ['炒め物', '炒めもの', 'いためもの', '炒めた'], (d) => /炒め/.test(d.name) || has(d, '炒め物')),
  type('salad', 'サラダ', ['サラダ'], (d) => /サラダ|コールスロー|マリネ|カルパッチョ|カプレーゼ|なます|ライタ/.test(d.name), { side: true }),
  // 食べる人・場面
  {
    key: 'kids', mod: '子どもも食べやすい', noun: '子どもも食べやすい料理', fit: (d) => (d.spicy ? 0 : has(d, '子どもに人気') ? 1 : d.kidFriendly ? 0.6 : 0),
    words: [/(子ども|子供|こども|キッズ|幼児|ちびっこ)(たち|達)?(でも|が|も|に|の|向け|むけ|用|ウケ|うけ)*(食べ|たべ|好き|すき|喜|よろこ|人気)?(やすい|られる|な|ぶ)?/],
  },
  { key: 'mild', mod: '辛くない', noun: '辛くない料理', fit: (d) => yes(!d.spicy), words: [/(辛|から)く(な(い|く)|ねー)/, /(辛|から)(すぎ|過ぎ)な/, '甘口', /辛(さ|み)(控|ひか|抜|ぬ|なし|少)/] },
  { key: 'spicy', mod: '辛い', noun: '辛い料理', fit: (d) => yes(d.spicy), words: ['辛い', '辛め', '辛口', '激辛', 'ピリ辛', 'スパイシー', /から(い|め)(?!る)/] },
  {
    key: 'season', mod: '旬の', noun: '旬の料理', side: true, words: ['旬', '季節', '冬らしい', '冬っぽい', '夏らしい', '夏っぽい', '春らしい', '秋らしい'],
    fit: (d, k) => yes(!!d.seasonMonths?.length || mostly(d, k, (i) => !!i.seasonMonths?.includes(k.month))),
  },
  type('warm', '温まる料理', [/温(か|ま)/, /あ(た|っ)たか/, /あ(た|っ)たま/, '寒い', 'ほっこり'], (d) => isSoupy(d) || isPot(d) || (isStewed(d) && d.role === 'main'), { mod: '温まる' }),
  type('feast', 'ごちそうらしい料理', ['ごちそう', 'ご馳走', '豪華', '贅沢', 'ぜいたく', '特別', 'パーティ', 'おもてなし', 'お祝い', 'クリスマス', '誕生日', 'バースデー', '記念日', '華やか', 'はなやか', '見栄え'], (d) => has(d, 'ごちそう', '見栄え', 'ボリューム', '焼肉風', 'ホットプレート'), { mod: 'ごちそうらしい' }),
  type('stock', '作り置きできる料理', ['作り置き', '作りおき', 'つくりおき', '常備菜'], (d) => has(d, '作り置き'), { mod: '作り置きできる', side: true }),
  type('bento', 'お弁当にもなる料理', ['お弁当', '弁当'], (d) => has(d, 'お弁当にも'), { mod: 'お弁当にもなる', side: true }),
  type('wash', '洗い物の少ない料理', ['洗い物', 'フライパンひとつ', 'フライパン1つ', '鍋ひとつ', 'ワンパン'], (d) => has(d, '洗い物少なめ', 'フライパンひとつ', '鍋ひとつ', 'ワンプレート', 'ワンボウル', '丼', '電子レンジ'), { mod: '洗い物の少ない' }),
  { key: 'new', mod: 'はじめての', noun: 'はじめての料理', fit: (d, k) => yes(k.isNew(d)), words: ['新しい', '初めて', 'はじめて', '珍し', 'めずらし', '変わった', '冒険', 'チャレンジ', /(作|食べ|つく|たべ)(った|た)こと(の|が)?ない/] },
  { key: 'usual', mod: 'いつもの', noun: 'いつもの料理', fit: (d, k) => (isFavorite(k.household, d.id) || !k.isNew(d) ? 1 : has(d, '定番') ? 0.6 : 0), words: ['いつもの', '定番', '慣れた', '慣れてる', 'おなじみ', '普通の', '家庭的', '家庭料理'] },
  { key: 'favorite', mod: '家族が好きな', noun: '家族が好きな料理', fit: (d, k) => yes(isFavorite(k.household, d.id)), words: ['好物', 'お気に入り', '好きなもの', '好きな料理'] },
  { key: 'world', mod: '外国の', noun: '外国の料理', fit: (d) => yes(d.genre !== 'wa' && d.genre !== 'yo'), words: ['外国の料理', '世界の料理', '海外の料理', '外国', '海外', /(いろいろな|色々な|いろんな|色んな|違う|ちがう)国/] },
];

const COUNTRY_NOUN: Partial<Record<Genre, string>> = {
  wa: '和食', yo: '洋食', chu: '中華', kr: '韓国の料理', it: 'イタリアの料理', th: 'タイの料理', vn: 'ベトナムの料理', in: 'インドの料理', mx: 'メキシコの料理', eth: 'アジアの料理',
};

/** ジャンル・国の希望（言葉は、ほかの読み取りと同じ表を使う）。 */
function genreTopic(genre: Genre): Topic {
  const noun = COUNTRY_NOUN[genre] ?? '料理';
  const fits = (d: Dish) =>
    d.genre === genre ||
    (genre === 'yo' && d.genre === 'it') ||
    (genre === 'eth' && (['th', 'vn', 'in'] as Genre[]).includes(d.genre));
  return { key: `genre:${genre}`, kind: 'is', mod: noun.endsWith('の料理') ? noun.slice(0, -2) : `${noun}の`, noun, fit: (d) => yes(fits(d)) };
}

const bareName = (d: Dish) => d.name.replace(/[（(].*[）)]$/, '');

/** 料理の名前の希望。おなじ言葉がつく料理（「ハンバーグ」→ 豆腐ハンバーグ）も、少し下げて合うとみる。 */
function dishTopic(word: string, exact: Dish | undefined, like: Dish[]): Topic {
  const near = new Set(like.map((d) => d.id));
  const noun = exact ? bareName(exact) : word;
  return {
    key: `dish:${exact?.id ?? uniq([...near]).sort().join(',')}`,
    kind: 'is',
    mod: `${noun}の`,
    noun,
    fit: (d) => (exact && d.id === exact.id ? 1 : near.has(d.id) ? (exact ? 0.6 : 1) : 0),
    side: [...(exact ? [exact] : []), ...like].some((d) => d.role === 'side' || d.role === 'soup'),
  };
}

/** 食材の名前の希望（「キャベツを使って」「しいたけ抜き」）。名前にその語が入る料理（「うどん」→ 卵とじうどん）も合うとみる。 */
function ingredientTopic(word: string, ing: Ingredient, like: Dish[]): Topic {
  const near = new Set(like.map((d) => d.id));
  return {
    key: `ing:${ing.id}`,
    kind: 'is',
    mod: `${word}を使う`,
    noun: `${word}を使う料理`,
    side: true,
    fit: (d, k) => (near.has(d.id) || ingredientsAtLeast(k, d, 'reason').has(ing.id) ? 1 : 0),
    contains: (d, k) => near.has(d.id) || uses(d, k, (i) => i.id === ing.id),
    allergen: ing.allergens.length > 0,
  };
}

// ---------------------------------------------------------------------------
// 文から希望の語をさがす
// ---------------------------------------------------------------------------

interface Hit {
  start: number;
  end: number;
  topic: Topic;
}

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 正規表現の中のカタカナも、ひらがなにそろえる（文の側は normalizeJa ずみ）。 */
const pattern = (w: string | RegExp) => new RegExp(typeof w === 'string' ? escape(n(w)) : w.source.replace(/[ァ-ヶ]/g, (c) => n(c)), 'g');

const TABLE: { topic: Topic; res: RegExp[] }[] = DEFS.map(({ words, ...t }) => ({ topic: { kind: 'is', ...t } as Topic, res: words.map(pattern) }));
const GENRES: { topic: Topic; res: RegExp[] }[] = [
  ...GENRE_WORDS.filter(([g]) => g !== 'th').map(([g, words]) => ({ topic: genreTopic(g), res: words.map(pattern) })),
  ...COUNTRY_WORDS.map(([g, words]) => ({ topic: genreTopic(g), res: words.map(pattern) })),
  { topic: genreTopic('eth'), res: [pattern('アジア')] },
];

/** 「焼き」「丼」など、食材のすぐ後ろに付いて料理の名前になる語。 */
const COOKED = /^(の)?(焼き?|やき|揚げ|あげ|炒め|いため|煮(?!込)|に(?=が|を)|丼|どん|汁|じる|和え|あえ|蒸し|むし|巻き|まき|ハンバーグ|ステーキ|ソテー|グラタン)(物|もの)?/;
const COOKED_N = new RegExp(COOKED.source.replace(/[ァ-ヶ]/g, (c) => n(c)));

/** 「20分以内」「15分で」。 */
const WITHIN = /(\d{1,2})分(以内|いない|まで|くらい|ぐらい|程度|で|の|もの|$)/g;

function hitsIn(t: string, raw: string, catalog: Catalog): Hit[] {
  const all: (Hit & { rank: number })[] = [];
  const add = (start: number, end: number, topic: Topic, rank: number) => all.push({ start, end, topic, rank });
  for (const { topic, res } of [...TABLE, ...GENRES]) {
    for (const r of res) for (const m of t.matchAll(r)) if (m[0]) add(m.index, m.index + m[0].length, topic, 0);
  }
  // タイ：ひらがなの「たい」（食べたい）と取り違えないように、もとの文がカタカナのときだけ。
  for (const m of raw.matchAll(/(?<![ァ-ヶー])タイ(?![ァ-ヶー])(の?料理|風)?/g)) add(m.index, m.index + m[0].length, genreTopic('th'), 0);
  for (const m of t.matchAll(WITHIN)) {
    const minutes = Number(m[1]);
    if (minutes >= 5) {
      add(m.index, m.index + m[0].length, {
        key: `within:${minutes}`, kind: 'quick', mod: `${minutes}分以内の`, noun: `${minutes}分以内で作れる料理`, minutes,
        fit: (d) => clamp((minutes - d.minutes) / 8, -1, 1),
      }, 0);
    }
  }
  for (const s of foodSpans(t, catalog)) {
    const word = t.slice(s.start, s.end);
    if (s.kind === 'dish') {
      const d = catalog.dishById.get(s.id);
      if (d) add(s.start, s.end, dishTopic(raw.slice(s.start, s.end), d, dishesLike(word, catalog)), 1);
      continue;
    }
    const ing = catalog.ingredientById.get(s.id);
    // 「朝ごはん」「ごはんに合う」のごはんは、食材（米）の話ではない。
    if (!ing || ing.id === 'rice') continue;
    // 「生姜焼き」「さばの味噌煮」のように、食材のあとに調理の語が続けば、料理の名前としてさがす。
    const tail = COOKED_N.exec(t.slice(s.end));
    const cooked = tail ? dishesLike(t.slice(s.start, s.end + tail[0].length), catalog) : [];
    if (tail && cooked.length > 0) {
      add(s.start, s.end + tail[0].length, dishTopic(raw.slice(s.start, s.end + tail[0].length), undefined, cooked), 1);
      continue;
    }
    add(s.start, s.end, ingredientTopic(raw.slice(s.start, s.end), ing, dishesLike(word, catalog)), 2);
  }
  // 長い語から取る。同じ長さなら、希望の語（「鶏肉」「カレー」）→ 料理 → 食材。
  const out: Hit[] = [];
  for (const h of all.sort((a, b) => b.end - b.start - (a.end - a.start) || a.rank - b.rank || a.start - b.start)) {
    if (!out.some((x) => h.start < x.end && x.start < h.end)) out.push(h);
  }
  out.sort((a, b) => a.start - b.start);
  // 「唐揚げとカレー」「カレーと唐揚げ」：とでつないだ、料理の名前の一部。
  const edges = [0, ...out.flatMap((h) => [h.start, h.end]), t.length];
  for (let i = 0; i < edges.length; i += 2) {
    const [from, to] = [edges[i], edges[i + 1]];
    const gap = t.slice(from, to);
    const lead = i > 0 ? (/^(と|や|・)/.exec(gap)?.[0].length ?? -1) : /(と|や|・)$/.test(gap) ? 0 : -1;
    if (lead < 0 || out.length === 0) continue;
    const more = looseTopic(gap.slice(lead), raw.slice(from + lead, to), catalog);
    if (more) out.push({ ...more, start: more.start + from + lead, end: more.end + from + lead });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** 文に出てくる希望の語（向きは見ない）。AI が書いた理由に、案にない食べ物や国の名前がないかを確かめるのに使う（osusume-ai.ts）。 */
export function topicsIn(text: string, catalog: Catalog): Topic[] {
  const raw = text.normalize('NFKC').replace(/\s+/g, '');
  return hitsIn(n(raw), raw, catalog).map((h) => h.topic);
}

// ---------------------------------------------------------------------------
// 日にち
// ---------------------------------------------------------------------------

const KANJI: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7 };
const WD: Record<string, number> = { 日: 0, 月: 1, 火: 2, 水: 3, 木: 4, 金: 5, 土: 6 };
const WD_KANA: Record<string, number> = { にち: 0, げつ: 1, か: 2, すい: 3, もく: 4, きん: 5, ど: 6 };
const WD_NAME = '日月火水木金土';

interface Days {
  dates: ISODate[];
  outside: string[];
  everyday: boolean;
  count: DayCount | null;
  masked: string;
}

/** 書かれた日を、この案の日に当てる（「水曜」は、案の水曜。「今日」「明日」は、その日が案にあれば）。 */
function daysIn(t: string, dates: readonly ISODate[], today: ISODate): Days {
  const picked: ISODate[] = [];
  const outside: string[] = [];
  let s = t;
  let everyday = false;
  let count: Days['count'] = null;
  const take = (r: RegExp, f: (m: RegExpExecArray) => boolean | void) => {
    s = s.replace(r, (...args) => {
      const m = args.slice(0, args.findIndex((x) => typeof x === 'number')) as unknown as RegExpExecArray;
      return f(m) === false ? m[0] : '＿'.repeat(m[0].length);
    });
  };
  const weekday = (wd: number) => {
    const hit = dates.filter((d) => weekdayOf(d) === wd);
    if (hit.length > 0) picked.push(...hit);
    else outside.push(`${WD_NAME[wd]}曜`);
  };
  const day = (d: ISODate, name: string) => (dates.includes(d) ? picked.push(d) : outside.push(name));
  take(/平日|へいじつ/g, () => void picked.push(...dates.filter((d) => ![0, 6].includes(weekdayOf(d)))));
  take(/土日|週末|しゅうまつ|どにち/g, () => {
    const hit = dates.filter((d) => [0, 6].includes(weekdayOf(d)));
    if (hit.length > 0) picked.push(...hit);
    else outside.push('土日');
  });
  take(/([月火水木金土日])曜日?/g, (m) => weekday(WD[m[1]]));
  take(/(げつ|か|すい|もく|きん|ど|にち)ようび?/g, (m) => weekday(WD_KANA[m[1]]));
  // 「月水金は」「火・木は」：曜を書かない並び。
  take(/(?<![一-龥々])([月火水木金土日])(?:[・と、,]?[月火水木金土日])+(?=は|に|の|も|を|だけ)/g, (m) => {
    const chars = m[0].match(/[月火水木金土日]/g) ?? [];
    if (new Set(chars).size !== chars.length || m[0] === '月日') return false;
    chars.forEach((c) => weekday(WD[c]));
  });
  take(/^([月火水木金土日])(?=は|に|も|だけ)/g, (m) => weekday(WD[m[1]]));
  take(/(\d{1,2})[/月](\d{1,2})日?/g, (m) => {
    const key = `-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    const d = dates.find((x) => x.endsWith(key));
    if (d) picked.push(d);
    else outside.push(m[0]);
  });
  // 「30日は」：案の日にちなら、その日（「魚を2日」の2日は、日数）。
  take(/^(\d{1,2})日(?=は|の|に)/g, (m) => {
    const d = dates.find((x) => Number(x.slice(8)) === Number(m[1]));
    if (!d && Number(m[1]) <= 7) return false;
    if (d) picked.push(d);
    else outside.push(m[0]);
  });
  take(/明後日|あさって/g, () => void day(addDays(today, 2), 'あさって'));
  take(/明日|あした/g, () => void day(addDays(today, 1), '明日'));
  take(/今日|きょう|今夜|今晩/g, () => void day(today, '今日'));
  take(/前半|はじめの(ほう|方)/g, () => void picked.push(...dates.slice(0, Math.floor(dates.length / 2))));
  take(/後半|(後|おわり|終わり)の(ほう|方)/g, () => void picked.push(...dates.slice(Math.ceil(dates.length / 2))));
  // 「水曜以外は」：ほかの日。
  if (picked.length > 0 && /＿以外|＿いがい/.test(s)) {
    s = s.replace(/以外|いがい/, (x) => '＿'.repeat(x.length));
    const but = new Set(picked);
    picked.splice(0, picked.length, ...dates.filter((d) => !but.has(d)));
  }
  take(/毎日|まいにち|全部|ぜんぶ|すべて|全て|全日|どの日も|ずっと|(1|一)週間/g, () => void (everyday = true));
  take(/(あと|もう)?(?:週に?)?(?<!\d)([1-7一二三四五六七])(?:日|回|つ|食)(?!目|前|後|以内)(間|だけ|くらい|ぐらい|ほど|分)?(まで|でいい|でよい|で十分|にして減ら|に減ら)?/g, (m) => {
    count = { count: KANJI[m[2]] ?? Number(m[2]), more: !!m[1], max: !!m[4] || m[3] === 'だけ' };
  });
  take(/週に?([1-7一二三四五六七])(?![間目末\d])(まで)?/g, (m) => {
    count = { count: KANJI[m[1]] ?? Number(m[1]), more: false, max: !!m[2] };
  });
  return { dates: uniq(picked).sort(), outside: uniq(outside), everyday, count, masked: s };
}

// ---------------------------------------------------------------------------
// 向き（増やす・減らす）と、つなぎ
// ---------------------------------------------------------------------------

const TAIL = '(?:料理|めにゅー|系|もの|物|っぽいの|の日|のおかず|おかず|類|味|感じ|りょうり)*';
const FILL = '(?:は|が|を|も|って|とか|ばかり|ばっかり|の|に|もう|ちょっと|少し|すこし|あまり|あんまり|なるべく|できるだけ|もっと|入り|いり|使った|つかった|使う)*';
const NONE_WORDS =
  'なし|無し|ぬき|抜き|抜い|ぬい|以外|いがい|いらない|要らない|やめ|止め|よして|嫌|いや(?!す)|きらい|苦手|にがて|なくし|無くし|外し|はずし|避け|さけ|入れない|いれない|使わない|つかわない|出さない|ださない|食べられない|たべられない|食べない|食べれない|だめ|駄目|ng|じゃな|ではな|でな|飽き|あき(?!な)|除い|のぞい';
const LESS_WORDS = '減ら|へら|少な(?!い)|すくな(?!い)|控え|ひかえ|多い(?!と|方|ほう|め)|多すぎ|おおすぎ|続|つづ|より|ばかり|ばっかり';
const LESS = new RegExp(`^${TAIL}${FILL}(?:${NONE_WORDS}|${LESS_WORDS})`);
const NONE = new RegExp(`^${TAIL}${FILL}(?:${NONE_WORDS})`);
/** 並べただけ（「豚肉と牛肉」）：向きは、後ろの語と同じ。 */
const AND_THEN = /^(料理|の料理|系)?(と|や|・|も|とか|か|&|,|、)$/;
/** 前の語が後ろの語をくわしくしている（「さっぱりした魚」「早く作れる丼」「えびのパスタ」）：両方に合う料理。 */
const JOINED =
  /^(し(た|て)|した感じの|な|の|い|く|くて|で|て|めの|めで|めな|感じの|系の|系で|っぽい|っぽくて|を使った|をつかった|を使う|が入った|入りの|の入った|たっぷりの|が多い|の多い|作れる|つくれる|でき(る|て)|食べられる|食べやすい|向けの|むけの|もの|る|きる|めの|に作れる|に食べられる|そうな)*$/;

/** 希望の向きが、どちらに書いても同じもの（子ども向けでない・手間のかかる物を頼む人はいない）。 */
const ALWAYS_MORE = new Set(['kids', 'quick', 'cheap', 'mild', 'favorite', 'usual', 'feast']);
/** 反対の希望（「こってりは減らして」＝さっぱり）。 */
const OPPOSITE: Record<string, string> = { light: 'heavy', heavy: 'light', spicy: 'mild', new: 'usual', slow: 'quick' };
const topicOf = (key: string) => TABLE.find((x) => x.topic.key === key)!.topic;

/** 読めたけれど、ここではできないこと。 */
const TALK: [AskTalk, RegExp][] = [
  ['undo', /(元|もと|さっき|前)(の案|の献立|の方|のほう|のまま|どおり|通り)?に?(戻|もど)|^(戻|もど)(し|っ|る)|取り消|とりけ/],
  ['allergy', /あれるぎ|あなふぃらき|除去/],
  ['nutrition', /かろり|糖質|塩分|減塩|だいえっと|たんぱく質|栄養|ぷりん体|血圧|血糖|(痩|や)せ/],
  ['budget', /予算|\d+円|万円/],
  ['sides', /副菜|ふくさい|付け合わせ|つけあわせ|小鉢|品数|[1-4一二三四]品/],
  ['meals', /朝(ごはん|ご飯|食)|昼(ごはん|ご飯|食)|お昼|らんち|もーにんぐ/],
  ['eatout', /外食|がいしょく|外で食べ|食べない|いらない|出前|出かけ|でかけ|飲み会|のみかい|いない/],
  ['fine', /^(ok|おっけー|いい(ね|です|感じ)|これで|ありがと|決め|きめ|完璧|ばっちり|最高|大丈夫|問題ない|気に入)/],
];
const ANOTHER =
  /(別|べつ|ほか|他)の(料理|もの|物|の|案|献立|め|やつ|ぱたーん)|別ので|(違う|ちがう)(料理|もの|物|の|案|献立|感じ|ぱたーん)|(全部|ぜんぶ|ぜんぜん)?(変え|かえ|替え|換え)(て|たい|よう)|作り直|つくりなお|組み直|くみなお|ちぇんじ|しゃっふる|飽き|気分じゃな|いまいち|びみょう|微妙/;
/** もう入っていても、さらに足す。 */
const MORE = /増や|ふや|もっと|追加|多め|おおめ|多く|おおく|たっぷり|足し|(あと|もう)(1|一)/;
/** 半分より多くする。 */
const MOST = /中心|ちゅうしん|めいん|たくさん|(?<!腹|なか)いっぱい|だらけ|(ばかり|ばっかり)に|づくし|尽くし/;
const SIDE_ONLY = /副菜|ふくさい|付け合わせ|つけあわせ|小鉢|もう(1|一)品/;

/** 公開（osusume-ask.ts・osusume.ts）：書いてもらった希望を読む。dates は、この案の日。 */
export function readAsk(text: string, ctx: { catalog: Catalog; dates: readonly ISODate[]; today: ISODate }): Ask {
  const raw = text.normalize('NFKC').replace(/\s+/g, '').slice(0, 200);
  const ask: Ask = { wants: [], another: null, talk: null, outside: [] };
  /** 日だけを書いた節（「水曜は、早く作れるもの」）の日を、次の節に使う。 */
  let carried: Days | null = null;
  let anotherDates: ISODate[] = [];
  for (const m of raw.matchAll(/[^、。,.!！?？\n]+/g)) {
    const own = m[0];
    const found = daysIn(n(own), ctx.dates, ctx.today);
    ask.outside.push(...found.outside);
    const t = found.masked;
    const hits = hitsIn(t, own, ctx.catalog);
    const dated = found.dates.length > 0 || found.outside.length > 0 || found.everyday || found.count !== null;
    const days: Days = dated || !carried ? found : carried;
    if (hits.length === 0) {
      const loose = looseTopic(t, own, ctx.catalog);
      if (loose) hits.push(loose);
    }
    if (hits.length === 0) {
      if (ANOTHER.test(t)) {
        ask.another ??= { dates: [] };
        anotherDates = [...anotherDates, ...days.dates];
      }
      if (dated) carried = found;
      continue;
    }
    // 後ろの語から順に、向きを決める（「豚肉と牛肉を減らして」の豚肉は、牛肉と同じ向き）。
    const dir = hits.map(() => ({ less: false, none: false }));
    for (let i = hits.length - 1; i >= 0; i--) {
      const after = t.slice(hits[i].end, hits[i + 1]?.start ?? t.length);
      if (hits[i + 1] && AND_THEN.test(after)) dir[i] = dir[i + 1];
      else if (hits[i + 1] && JOINED.test(after)) dir[i] = dir[i + 1];
      else dir[i] = { less: LESS.test(after), none: NONE.test(after) };
    }
    const sideOnly = SIDE_ONLY.test(t);
    let group: Topic[] = [];
    hits.forEach((h, i) => {
      group.push(h.topic);
      const after = t.slice(h.end, hits[i + 1]?.start ?? t.length);
      if (hits[i + 1] && !AND_THEN.test(after) && JOINED.test(after)) return;
      let { less, none } = dir[i];
      let topics = group;
      group = [];
      // 「子どもが辛いの苦手」：減らすのは、子ども向けのほうではなく、辛い料理。
      if (topics.length > 1 && less) {
        const rest = topics.filter((x) => !ALWAYS_MORE.has(x.key));
        if (rest.length > 0) topics = rest;
      }
      if (topics.length === 1 && less) {
        const { key } = topics[0];
        if (ALWAYS_MORE.has(key)) less = none = false;
        else if (OPPOSITE[key]) {
          topics = [topicOf(OPPOSITE[key])];
          less = none = false;
        }
      }
      const [more, most] = [MORE.test(t) || !!days.count?.more, MOST.test(t)];
      ask.wants.push({ topics, less, none, dates: days.dates, everyday: days.everyday, days: days.count, more, most, sideOnly });
    });
    carried = null;
  }
  ask.outside = uniq(ask.outside);
  if (ask.another) ask.another.dates = uniq(anotherDates).sort();
  if (ask.wants.length > 0) ask.another = null;
  const all = n(raw);
  // アレルギーの話と「元に戻して」は、ほかの希望より先に答える。
  for (const [talk, r] of TALK) {
    if (!r.test(all)) continue;
    if (talk !== 'undo' && talk !== 'allergy' && (ask.wants.length > 0 || ask.another)) continue;
    ask.talk = talk;
    break;
  }
  return ask;
}

const CUT =
  /(が|を|は|も|に|で|の|と)*(いい|良い|よい|食べたい|たべたい|して|したい|しよう|増や|ふや|入れ|いれ|減ら|へら|なし|無し|やめ|嫌|いや|苦手|飽き|以外|抜き|ぬき|多め|おおめ|少なめ|お願い|おねがい|希望|作りたい|つくりたい|ほしい|欲しい|追加|つけ|付け|変え|かえ|替え|じゃな).*$/;

/** 料理の名前の一部（「照り焼きが食べたい」「唐揚げなし」）。 */
function looseTopic(t: string, raw: string, catalog: Catalog): Hit | null {
  const start = t.search(/[^＿はもにのをがとや]/);
  if (start < 0) return null;
  const noun = t.slice(start).replace(CUT, '').replace(/(が|を|は|も|に|で|の|と)+$/, '');
  if (noun.length < 2 || noun.includes('＿')) return null;
  const like = dishesLike(noun, catalog);
  if (like.length === 0 || like.length > 12) return null;
  return { start, end: start + noun.length, topic: dishTopic(raw.slice(start, start + noun.length), undefined, like) };
}

/** 希望の名前（「さっぱりした魚の料理」）。 */
export function wantName(w: Pick<AskWant, 'topics'>): string {
  const xs = w.topics;
  return xs.map((t, i) => (i < xs.length - 1 ? t.mod : t.noun)).join('');
}

/** 料理が、希望のすべてに合うか（「さっぱりした魚の料理」なら、さっぱりしていて、魚の料理）。 */
export function matches(w: Pick<AskWant, 'topics'>, dish: Dish, kit: WishKit): boolean {
  return w.topics.every((t) => t.fit(dish, kit) >= (t.kind === 'is' ? 0.5 : 0.3));
}

/** 「なし」「抜き」にあたる料理か（少しでも入っている料理も）。 */
export function contains(w: Pick<AskWant, 'topics'>, dish: Dish, kit: WishKit): boolean {
  return w.topics.every((t) => (t.contains ? t.contains(dish, kit) : t.fit(dish, kit) >= (t.kind === 'is' ? 0.5 : 0.3)));
}

/** 料理が希望に合うほど大きい値（−1〜1）。献立を選ぶときの点数に足す（osusume.ts の Liking）。 */
export function likes(w: AskWant, dish: Dish, kit: WishKit): number {
  if (w.less) return (w.none ? contains(w, dish, kit) : matches(w, dish, kit)) ? -1 : 0;
  const v = w.topics.map((t) => t.fit(dish, kit));
  return v.length === 0 ? 0 : clamp(Math.min(...v) * 0.5 + (v.reduce((a, b) => a + b, 0) / v.length) * 0.5);
}
