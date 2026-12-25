// 「いまある物で作る」に書いてもらった食材を読む：「キャベツ、にんじん少し、豚こま」「卵はもうない」。
// ここは言葉を読むだけ。選べる食材かどうかと、画面の返事は、呼んだ側（画面の fridge.ts）が決める。
// 写真から読み取った食材の名前も、ここを通して食材にする予定（DESIGN.md 3-21）。
// 照合は parser.ts と同じく normalizeJa（NFKC・カタカナ→ひらがな・空白なし）した文で行い、読めなかった語は、書かれたとおりに返す。
import type { Catalog, StockLevel } from './types';
import { pantrySpans } from './parser';
import { normalizeJa, uniq } from './util';

/** 書いてもらった食材。 */
export interface FoodText {
  /** 見つけた食材（書かれた順。同じ物を2回書いたら、あとに書いた量）。 */
  foods: { id: string; name: string; level: StockLevel }[];
  /** できあがった料理の名前だった物（「カレーの残り」の「カレー」）。 */
  dishes: string[];
  /** 読めなかった語（書かれたとおり）。 */
  unknown: string[];
}

/** 「少し」と数える言い方（1パックの半分まで）。 */
const LITTLE = '少し|すこし|少々|ちょっと|ちょびっと|ちょこっと|わずか|半分|はんぶん|残り|のこり|余り|あまり|切れ端|きれはし|使いかけ|つかいかけ|1/[234]';
/** 食材のすぐ後ろ（「にんじんが少し」「大根の残り」「もやし残り半分」）。 */
const LITTLE_AFTER = new RegExp(`^(?:が|は|も|を|の)?(?:あと|もう|ほんの|まだ)?(?:${LITTLE})`);
/** 食材のすぐ前（「少しの大根」「残ったキャベツ」「使いかけの玉ねぎ」）。 */
const LITTLE_BEFORE = new RegExp(`(?:${LITTLE}|余った|あまった|残った|のこった)(?:だけ)?の?$`);
/** もうない（「卵はもうない」「牛乳は切れた」「豆腐は使っちゃった」）。 */
const GONE_AFTER =
  /^(?:が|は|も|を)?(?:もう|全部|ぜんぶ)?(?:ない|無い|なし|無し|ありません|切れた|切れて|切らして|きれた|使った|使っちゃ|使い切|つかった|つかいき|なくな|無くな|食べた|食べちゃ)/;

/** 数と単位（「2本」「300g」「半玉」）。 */
const AMOUNT =
  '(?:約)?(?:[0-9.]+(?:/[0-9]+)?|[一二三四五六七八九十半])(?:個|こ|本|ほん|玉|たま|丁|ちょう|枚|まい|切れ|きれ|束|たば|袋|ふくろ|ぱっく|缶|かん|匹|ひき|尾|房|株|g|ぐらむ|kg|きろ|ml|cc|人分|人前|つ|箱|はこ|びん|瓶|節|かけ|片|杯)?';
/** 食材の名前ではない言い回し。並べた語が、これだけでできていれば「見つからない物」に数えない。 */
const TALK = [
  '冷蔵庫|冷凍庫|野菜室|冷凍|れいとう|うち|家|いえ|今日|きょう|昨日|きのう|いま|今|食材|材料|料理|献立|晩ごはん|夕食|夕飯',
  '残り物|何か|なにか|何が|なにが|何を|なにを|何|なに|作れる|つくれる|作れます|作りたい|作って|作る|使える|使って|使いたい|できる|できます|教えて',
  'あとは|あと|それと|それから|ほかに|ほか|他に|他|たぶん|多分|まだ|もう|たくさん|いっぱい|たっぷり|くらい|ぐらい|ほど|だけ|など|とか',
  'あります|あった|あって|ある|あり|残ってる|残って|のこって|います|いる|です|ます|ました|るんだけど|んだけど|だけど|けど|から|ので|かな|かも|ください|お願い',
  LITTLE,
].join('|');
const JOINT = '[とやもがはをのにでかねよ!?…()「」:=~-]{0,2}';
const TALK_ONLY = new RegExp(`^${JOINT}(?:(?:${AMOUNT}|${TALK})${JOINT})+$`);
const HEAD = new RegExp(`^(?:${AMOUNT}|${TALK})(?:の|に|は|も|が)?`);
const TAIL = new RegExp(`(?:の|が|は|も|を)?(?:${AMOUNT}|${TALK})$`);

/** 並べた語の区切り（「1/2」の「/」では切らない）。 */
const SEPARATOR = /[、,，。．・･;；|｜\s]+|(?<![0-9])[/／](?![0-9])/;

/** 書いた文を、1つずつの語に分ける。かっこの中（「鮭（2切れ・冷凍）」）では切らない。 */
const wordsOf = (text: string): string[] =>
  text
    .normalize('NFKC')
    .replace(/\([^()]*\)/g, (m) => m.replace(/[、,。.・･\s]/g, ''))
    .split(SEPARATOR)
    .filter((w) => w);

/** 照合用の形に直した語と、その1文字ずつが、もとの語のどこにあるか。 */
function folded(raw: string): { t: string; at: number[] } {
  let t = '';
  const at: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const c = normalizeJa(raw[i]);
    for (let k = 0; k < c.length; k++) at.push(i);
    t += c;
  }
  return { t, at };
}

/** 物の名前らしい語か（数・単位・言い回しだけなら false）。 */
const isWord = (t: string): boolean => (t.length >= 2 || /[一-龠々]/.test(t)) && !TALK_ONLY.test(t);

/** 文の途中の「と」「や」のあとに続く、動きや様子の言葉（「作りたいと思う」）。並べた物の名前には数えない。 */
const isVerb = (raw: string): boolean => /[一-龠々][ぁ-ゖ]*[うくぐすつぬぶむるたてでいだ]$/.test(raw);

/** 読めなかった語の、書かれたとおりの形（前後の数・単位・言い回しは外す。長い文は切る）。 */
function shown(raw: string): string {
  const { t, at } = folded(raw);
  let [from, to] = [0, t.length];
  for (let m = HEAD.exec(t); m && isWord(t.slice(from + m[0].length, to)); m = HEAD.exec(t.slice(from, to))) from += m[0].length;
  for (let m = TAIL.exec(t.slice(from, to)); m && isWord(t.slice(from, to - m[0].length)); m = TAIL.exec(t.slice(from, to))) to -= m[0].length;
  const word = raw.slice(at[from], at[to - 1] + 1);
  return word.length > 14 ? `${word.slice(0, 13)}…` : word;
}

/** 公開API：書いてもらった食材を読む。 */
export function readFoodText(text: string, catalog: Catalog): FoodText {
  const foods = new Map<string, StockLevel>();
  const dishes: string[] = [];
  const unknown: string[] = [];
  let last: string | null = null;
  const put = (id: string, level: StockLevel) => {
    foods.delete(id);
    foods.set(id, level);
    last = id;
  };
  for (const raw of wordsOf(text)) {
    const { t, at } = folded(raw);
    const spans = pantrySpans(t, catalog);
    if (spans.length === 0) {
      // 「にんじん 少し」のように、量だけを離して書いたとき。
      if (last && GONE_AFTER.test(t)) put(last, 'none');
      else if (last && LITTLE_AFTER.test(t)) put(last, 'some');
      else if (isWord(t)) unknown.push(shown(raw));
      continue;
    }
    /** 食材と食材のあいだの文を「と」「や」で切る（並べた語なのに読めなかった物をひろうため）。 */
    const pieces = (from: number, to: number): string[] => (to > from ? raw.slice(at[from], at[to - 1] + 1) : '').split(/[とや]/);
    const miss = (piece: string) => {
      if (isWord(normalizeJa(piece)) && !isVerb(piece)) unknown.push(shown(piece));
    };
    let done = 0;
    spans.forEach((s, i) => {
      const before = t.slice(done, s.start);
      const after = t.slice(s.end, spans[i + 1]?.start ?? t.length);
      const gone = GONE_AFTER.exec(after);
      const little = gone ? null : LITTLE_AFTER.exec(after);
      // 1つめの語の前と、語と語のあいだで、「と」「や」にはさまれた物だけ（食材にくっついた言葉は、量や言い回し）。
      pieces(done, s.start).forEach((p, k, all) => {
        if ((k > 0 || i === 0) && k < all.length - 1) miss(p);
      });
      if (s.kind === 'dish') {
        dishes.push(catalog.dishById.get(s.id)?.name ?? s.id);
        last = null;
      } else put(s.id, gone ? 'none' : little || LITTLE_BEFORE.test(before) ? 'some' : 'plenty');
      done = s.end + ((gone ?? little)?.[0].length ?? 0);
    });
    pieces(done, t.length).forEach((p, k) => {
      if (k > 0) miss(p);
    });
  }
  return {
    foods: [...foods].map(([id, level]) => ({ id, name: catalog.ingredientById.get(id)?.name ?? id, level })),
    dishes: uniq(dishes),
    unknown: uniq(unknown),
  };
}
