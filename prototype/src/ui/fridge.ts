// 「いまある物で作る」の画面の決まり（React を使わない部分）：札の答えの数え方、書いてもらった食材の入れ方、画面の文。
// どの料理が作れるかの計算は、エンジン（engine/fridge.ts）。動きは useFridge.ts、描くのは components/FridgeSheet.tsx。
import type {
  AppState,
  Catalog,
  FridgeBuy,
  FridgeDish,
  FridgeFood,
  FridgeGroup,
  FridgeGroupKey,
  FridgeMeal,
  FridgePick,
  FridgeResult,
  ISODate,
  NoCardReason,
  NoDishReason,
  StockLevel,
} from '../engine';
import {
  WEEKDAY_JA,
  addDays,
  diffDays,
  findDish,
  formatJa,
  mealSwapSentences,
  putBackText,
  readFoodText,
  savedText,
  swapSentences,
  weekdayOf,
  whyNoCard,
} from '../engine';
import { isRecord } from './drafts';
import type { Fits } from './drafts';

/** 食材を選ぶ画面・作れる料理の画面。 */
export type FridgeStep = 'foods' | 'dishes';

/** 組の見出しへ送るボタン（短い名前と絵）。 */
export const GROUP_JUMP: Readonly<Record<FridgeGroupKey, { label: string; art: string }>> = {
  stock: { label: '買った物', art: 'basket' },
  meat: { label: '肉・魚', art: 'pork' },
  dairy: { label: '卵・豆腐', art: 'tofu' },
  veg: { label: '野菜', art: 'carrot' },
  other: { label: 'その他', art: 'can_fish' },
};

/** 札を押して変えた答え（食材の id ごと）。はじめから入っている答えと同じ物は、入れない。 */
export type FridgeEdits = Readonly<Record<string, StockLevel>>;

const LEVELS: readonly StockLevel[] = ['none', 'some', 'plenty'];
export const isFridgeEdits: Fits<FridgeEdits> = (v): v is FridgeEdits =>
  isRecord(v) && Object.values(v).every((x) => (LEVELS as readonly unknown[]).includes(x));

/** 札に書く答え。 */
export const LEVEL_LABEL: Readonly<Record<StockLevel, string>> = { plenty: 'ある', some: '少し', none: 'なし' };

// ---------------------------------------------------------------------------
// 札の答え
// ---------------------------------------------------------------------------

export function levelOf(food: FridgeFood, edits: FridgeEdits): StockLevel {
  return edits[food.id] ?? food.level ?? 'none';
}

/** 札を1回押したあとの答え：なし → ある → 少し → なし。「切れた」と聞いている調味料は、ある・なしだけ。 */
export function nextLevel(food: FridgeFood, now: StockLevel): StockLevel {
  if (now === 'none') return 'plenty';
  return now === 'plenty' && !food.ranOut ? 'some' : 'none';
}

/** 答えを変える。はじめの答えに戻ったら、変えていないことにする（押し間違いで、在庫の記録を消さない）。 */
export function withLevel(edits: FridgeEdits, food: FridgeFood, level: StockLevel): FridgeEdits {
  const { [food.id]: _, ...rest } = edits;
  return level === (food.level ?? 'none') ? rest : { ...rest, [food.id]: level };
}

/** 選んだ食材（家にあると数える物）。いま選んだ物を先に、あとは札の並びの順。 */
export function chosenFoods(groups: readonly FridgeGroup[], edits: FridgeEdits): { food: FridgeFood; level: StockLevel }[] {
  const foods = groups.flatMap((g) => g.foods);
  const recent = Object.keys(edits).reverse();
  const first = recent.flatMap((id) => foods.filter((f) => f.id === id));
  return [...first, ...foods.filter((f) => !first.includes(f))].map((food) => ({ food, level: levelOf(food, edits) })).filter((x) => x.level !== 'none');
}

/** エンジンに渡す答え。はじめから選んであった物を外したら「もうない」と伝える。選んでいない物は、何も言わない。 */
export function picksOf(groups: readonly FridgeGroup[], edits: FridgeEdits): FridgePick[] {
  return groups
    .flatMap((g) => g.foods)
    .filter((f) => edits[f.id] !== undefined || f.level !== null)
    .map((f) => ({ ingredientId: f.id, level: levelOf(f, edits) }));
}

// ---------------------------------------------------------------------------
// 札の文
// ---------------------------------------------------------------------------

/** 「木曜」「今日」のような短い日の言い方。 */
const shortWhen = (today: ISODate, date: ISODate): string =>
  date === today ? '今日' : date === addDays(today, 1) ? '明日' : `${WEEKDAY_JA[weekdayOf(date)]}曜`;

/** 買ってからの日にち（「きのう」「3日前」）。 */
const agoText = (days: number): string => (days <= 0 ? '今日' : days === 1 ? 'きのう' : `${days}日前`);

/**
 * 札の名前の下に書くこと。old は、買ってから日がたっている物（色を変えて出す）。
 * ほかの日に使うことになっている物は、その日を書く（先に使うと、その日の分を買い足すことになるため）。
 */
export function foodNotes(state: Pick<AppState, 'today'>, food: FridgeFood): { text: string; old?: true }[] {
  if (food.ranOut) return [{ text: '切れた' }];
  const out: { text: string; old?: true }[] = [];
  const { record } = food;
  if (record?.frozen) out.push({ text: '冷凍' });
  else if (record) {
    const days = diffDays(state.today, record.acquiredOn);
    if (record.old) out.push({ text: `${agoText(days)}に買った`, old: true });
    else if (days >= 2) out.push({ text: `${agoText(days)}に買った` });
  }
  if (food.usedOn.length > 0) out.push({ text: `${food.usedOn.slice(0, 2).map((d) => shortWhen(state.today, d)).join('・')}に使う` });
  return out;
}

/** 組の見出しの下に書くこと。 */
export function groupNote(group: FridgeGroup): string | null {
  if (group.key !== 'stock') return null;
  return group.foods.some((f) => f.record?.old)
    ? 'まだありますか？ ない物は、押して外してください。買った日が古い物は、傷んでいないか見てから選んでください。'
    : 'まだありますか？ ない物は、押して外してください。';
}

// ---------------------------------------------------------------------------
// 書いて足す
// ---------------------------------------------------------------------------

/** 1回に読む文の長さ。 */
export const FOOD_TEXT_MAX = 200;
export const FOOD_TEXT_EXAMPLE = '豆腐、にんじん少し';

/** 名前を並べる（多いときは、はじめの数個と数）。 */
const listNames = (names: readonly string[], max = 6): string =>
  names.length > max ? `${names.slice(0, max).join('、')}など${names.length}品` : names.join('、');

const NO_DISH_WHY: Record<NoDishReason, string> = {
  safety: '家族の食べられない物が入る',
  taste: '選んだ国や好みに合わない',
  season: '季節が違う',
};

/** 札にない食材を選べないわけ（同じわけの物は、1文にまとめる）。names は「ハム、ベーコン」。 */
function noCardText(why: NoCardReason, names: string): string {
  if (why.kind === 'cannot') {
    const who = why.who.join('・');
    return why.brand ? `${names}は、${who}の食べられない物が入っている銘柄があるので選べません。` : `${names}は、${who}が食べられないので選べません。`;
  }
  if (why.kind === 'none') return `${names}を使う夕食は、まだありません。`;
  const reason = why.why.map((w) => NO_DISH_WHY[w]).join('か、');
  return `${names}を使う夕食は、${reason ? `${reason}ので、` : ''}いまは出せません。`;
}

/**
 * 書いてもらった食材を、札の答えに入れる。reply は、何を足したか・何が読めなかったかの返事（1文ずつ）。
 * date・groups は、いま札を出している日と、その札。
 */
export function addFoodText(
  state: AppState,
  catalog: Catalog,
  date: ISODate,
  groups: readonly FridgeGroup[],
  edits: FridgeEdits,
  text: string,
): { edits: FridgeEdits; added: string[]; reply: string[] } {
  const read = readFoodText(text.slice(0, FOOD_TEXT_MAX), catalog);
  const foods = new Map(groups.flatMap((g) => g.foods).map((f) => [f.id, f]));
  let next = edits;
  const added: { id: string; label: string }[] = [];
  const removed: string[] = [];
  const always: string[] = [];
  const noCard = new Map<string, { why: NoCardReason; names: string[] }>();
  for (const { id, name, level } of read.foods) {
    const food = foods.get(id);
    if (food) {
      const now = food.ranOut && level === 'some' ? 'plenty' : level;
      next = withLevel(next, food, now);
      if (now === 'none') removed.push(name);
      else added.push({ id, label: now === 'some' ? `${name}（少し）` : name });
    } else if (catalog.ingredientById.get(id)?.pantry) always.push(name);
    else {
      const why = whyNoCard(state, catalog, date, id);
      const same = noCard.get(JSON.stringify(why));
      if (same) same.names.push(name);
      else noCard.set(JSON.stringify(why), { why, names: [name] });
    }
  }
  const reply = [
    added.length > 0 ? `${listNames(added.map((x) => x.label))}を足しました。` : '',
    removed.length > 0 ? `${listNames(removed)}を外しました。` : '',
    always.length > 0 ? `${listNames(always)}は、いつも家にあるものとして数えています。` : '',
    ...[...noCard.values()].map(({ why, names }) => noCardText(why, listNames(names))),
    read.dishes.length > 0 ? `${read.dishes.map((d) => `「${d}」`).join('')}は料理の名前なので、食材として数えられません。` : '',
    read.unknown.length > 0 ? `${read.unknown.slice(0, 4).map((w) => `「${w}」`).join('')}は見つかりませんでした。別の呼び方で書いてみてください。` : '',
  ].filter((x) => x);
  return {
    edits: next,
    added: added.map((x) => x.id),
    reply: reply.length > 0 ? reply : ['食材の名前が見つかりませんでした。「キャベツ、豚こま」のように書いてください。'],
  };
}

// ---------------------------------------------------------------------------
// 作れる料理
// ---------------------------------------------------------------------------

/** 下のボタンの上の、作れる料理の数。 */
export function countText(result: Pick<FridgeResult, 'ready' | 'oneMore'>): string {
  if (result.ready.length === 0 && result.oneMore.length === 0) return 'もう少し選ぶと、作れる料理が出ます。';
  return `いまある物だけで ${result.ready.length}品・あと1品買えば ${result.oneMore.length}品`;
}

/** 作れる料理の札に出す、替えた材料・入れない物。 */
export const dishSwapText = (catalog: Catalog, dish: Pick<FridgeDish, 'dishId' | 'swaps'>): string =>
  mealSwapSentences(catalog, { dishIds: [dish.dishId], swaps: dish.swaps }).join('');

/** 決める前に見せる、買い物リストへの影響と、替えた材料（1文ずつ）。 */
export const mealTexts = (state: AppState, detail: FridgeMeal): string[] =>
  [...swapSentences(detail.foods, detail.without), putBackText(state, detail.putBack, true), savedText(detail.saved, true)].filter((x) => x);

/** はじめに出す料理の数。ほかは、押すと出る。 */
export const DISHES_FIRST = 4;
/** はじめに出す「あと1品」の数。 */
export const BUYS_FIRST = 8;

/** はじめの数だけ出す。選んでいる物が、それより後ろにあれば、それも出す。 */
export const firstOf = <T,>(list: readonly T[], count: number, all: boolean, on: (x: T) => boolean): T[] => list.filter((x, i) => all || i < count || on(x));

/** 選んでいる「あと1品」：選んだ料理に買う物があれば、それ（選んだ料理の札を、画面から消さない）。なければ、押した物。どちらもなければ、いちばん料理が増える物。 */
export function buyOf(result: FridgeResult, asked: string | null, dishId: string | null): FridgeBuy | null {
  const need = result.oneMore.find((d) => d.dishId === dishId)?.buy?.ingredientId ?? asked;
  return result.buys.find((b) => b.ingredientId === need) ?? result.buys[0] ?? null;
}

/** 選んでいる料理。選んでいた料理がもう作れなければ、いちばんのおすすめ。 */
export function dishOf(result: FridgeResult, asked: string | null, buy: FridgeBuy | null): FridgeDish | null {
  const all = [...result.ready, ...result.oneMore];
  return (
    all.find((d) => d.dishId === asked) ??
    result.ready[0] ??
    result.oneMore.find((d) => d.dishId === buy?.dishIds[0]) ??
    result.oneMore[0] ??
    null
  );
}

/** 夕食の日の言い方（「今日」「明日」「木曜」）。 */
export const dayText = (today: ISODate, date: ISODate): string => shortWhen(today, date);

/** 選んだ日の献立が、いま何か（決めると、入れ替わる）。 */
export function nowText(state: AppState, catalog: Catalog, date: ISODate): string {
  const id = state.meals.find((m) => m.date === date)?.dishIds[0];
  const name = id ? (findDish(state, catalog, id)?.name ?? null) : null;
  return name ? `${formatJa(date)}の献立は、いま「${name}」です。決めると、入れ替わります。` : `${formatJa(date)}の献立は、まだありません。`;
}

/** 決めたあとの、短い知らせ。 */
export function decidedText(today: ISODate, date: ISODate, dish: Pick<FridgeDish, 'name' | 'buy'>): string {
  const done = `${shortWhen(today, date)}の夕食を「${dish.name}」にしました。`;
  return dish.buy ? `${done}${dish.buy.name}は、買い物リストに入れました。` : done;
}

/** 決められなかったとき（選ぶあいだに、家族や献立が変わった）。 */
export const REFUSED_TEXT = '家族や献立が変わったので、決められませんでした。もう一度選んでください。';
