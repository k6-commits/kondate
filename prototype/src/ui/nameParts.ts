// 料理と食材の名前を、折り返してよい所で分ける（「さばの｜味噌煮」「キーマ｜カレー」）。せまい所で「キーマカ／レー」のように、
// 語の途中で折れないようにするため。日本語の文節で折る CSS（word-break: auto-phrase）は Safari になく、あっても、
// カタカナの続いた語の中の切れ目は分からない。分けた物をつなぐと、いつも元の名前に戻る。

/** この長さまでの語は、中で分けない（週の一覧の1行に入る長さ）。 */
const SHORT = 5;

/** 前の語とのあいだで折り返してよい、後ろに来ることば（料理の名前に出てくる物）。先に書いた物を先に当てはめる。 */
const TAILS = [
  // 料理
  'カレー', 'ライス', 'シチュー', 'ソテー', 'ステーキ', 'ハンバーグ', 'スパゲッティ', 'パスタ', 'グラタン', 'サラダ', 'スープ', 'フライ',
  'チャンプルー', 'チャップ', 'チゲ', 'サル', 'ロース', 'ブリトー', 'ボール', 'スロー', 'チーノ', 'ナーラ', 'パッツァ', 'ビアンコ',
  'コンカン', 'ガイ', 'クク', 'クン', 'ティッカ', 'ぎょうざ', 'うどん', 'そうめん', 'ごはん', 'おにぎり', 'そぼろ', 'からあげ',
  // 食材
  'キャベツ', 'チキン', 'チーズ', 'バター', 'トマト', 'ミルク', 'ヨーグルト', 'ペースト', 'ソース', 'たまご', 'きゅうり', 'わかめ', 'もやし', '大根',
  '切れ肉', 'えんどう', 'いんげん', 'ミックス', 'ベジタブル', 'ビーンズ', 'ヌードル', 'ペーパー',
  // 夕食がない日の「（みんな外で｜食べる）」
  '食べる',
  // 作り方
  'ごま和え', 'おかか和え', '卵焼き', '塩炒め', '炒め', '煮込み', '焼き', '蒸し',
];

/** 「の」「と」のすぐあとに来る、ひらがなで始まる食材（じゃがいもと｜ひき肉の）。この前は、いつも切れ目。 */
const HEADS = ['ひき肉', 'にんにく', 'じゃがいも'];

const isKanji = (c: string) => /[一-鿿々〆]/.test(c);
const isKatakana = (c: string) => /[゠-ヿ]/.test(c);

/** i の前が「の」「と」の切れ目か（「鶏むねと｜ブロッコリーの｜塩炒め」）。語の中の「の」「と」（きのこ・卵とじ）は切れ目にしない。 */
function afterParticle(name: string, i: number): boolean {
  if (name[i - 1] !== 'の' && name[i - 1] !== 'と') return false;
  const before = name[i - 2] ?? '';
  const next = name[i] ?? '';
  if (isKanji(next) || isKatakana(next) || HEADS.some((h) => name.startsWith(h, i))) return true;
  // あとがひらがなのときは、前が漢字・カタカナなら切れ目（鮭の｜ちゃんちゃん焼き）。「卵とじ」は1つの語。
  return (isKanji(before) || isKatakana(before)) && next !== 'じ';
}

/** 長い語を、中の切れ目で分ける（バター｜チキン｜カレー、豆腐｜ハンバーグ、ミルフィーユ｜鍋）。1文字だけの語は作らない。 */
function splitCompound(phrase: string): string[] {
  if (phrase.length <= SHORT) return [phrase];
  const parts: string[] = [];
  let start = 0;
  for (let i = 2; i < phrase.length; i++) {
    if (i - start < 2) continue;
    const rest = phrase.slice(i);
    const [before, next] = [phrase[i - 1], phrase[i]];
    const cut =
      TAILS.some((t) => rest.startsWith(t)) ||
      (isKanji(before) && isKatakana(next)) ||
      // 「風」「用」は前の語に付ける（ベトナム風｜なます、ピザ用｜チーズ）
      (isKatakana(before) && isKanji(next) && next !== '風' && next !== '用') ||
      (before === '風' && next !== '）');
    // 1文字だけ残る切り方は、前がとても長いとき（ミルフィーユ｜鍋）だけ。
    if (cut && (rest.length > 1 || i - start > SHORT)) {
      parts.push(phrase.slice(start, i));
      start = i;
    }
  }
  parts.push(phrase.slice(start));
  return parts;
}

/** 名前を、折り返してよい所で分ける。 */
export function nameParts(name: string): string[] {
  const phrases: string[] = [];
  let start = 0;
  for (let i = 1; i < name.length; i++) {
    const long = i - start >= 2 && name.length - i >= 2;
    // 読みがなや補足の「（…）」の前と、2つの料理をつなぐ「／」「・」のあと
    const mark = name[i] === '（' || name[i - 1] === '／' || name[i - 1] === '・';
    if (mark || (long && afterParticle(name, i))) {
      phrases.push(name.slice(start, i));
      start = i;
    }
  }
  if (start < name.length) phrases.push(name.slice(start));
  return phrases.flatMap(splitCompound);
}
