// 体に合わせる（パーソナル）の画面で使う、言葉・絵・色。
// 言葉は、部品1つに1つだけ。説明の文は置かない（DESIGN.md 3-22）。
import type { Activity, AllergenId, AppState, Body, Care, Catalog, EatSlot, Goal, Member, PersonDay, Sex, SlotDay } from '../engine';
import { isPersonal, personDay } from '../engine';
import { dishArt } from './art';

// ---------------------------------------------------------------------------
// 選ぶ物
// ---------------------------------------------------------------------------

export const GOAL_LABEL: Readonly<Record<Goal, string>> = { keep: 'いまのまま', slim: 'ダイエット', build: '筋トレ', health: '健康' };
export const GOAL_ART: Readonly<Record<Goal, string>> = { keep: 'rice', slim: 'tape', build: 'dumbbell', health: 'heart' };

export const SEX_LABEL: Readonly<Record<Sex, string>> = { female: '女性', male: '男性' };
export const ACTIVITY_LABEL: Readonly<Record<Activity, string>> = { low: '座る', normal: '歩く', high: 'よく動く' };
export const CARE_LABEL: Readonly<Record<Care, string>> = { early: '初期', mid: '中期', late: '後期', nursing: '授乳' };

/** 体重などが変わって、選べなくなった目的・食べる時間を直したときの、ひとこと（直していなければ、空）。 */
export function backNote(chosen: Body, fitted: Body): string {
  const goal = chosen.goal !== fitted.goal ? `目的は「${GOAL_LABEL[fitted.goal]}」` : '';
  if (fitted.window && chosen.window && fitted.window.hours !== chosen.window.hours) return `${goal ? `${goal}、` : ''}食べる時間は${fitted.window.hours}時間にしました。`;
  const time = chosen.window && !fitted.window ? '食べる時間は「なし」' : '';
  return goal || time ? `${[goal, time].filter(Boolean).join('、')}に戻しました。` : '';
}

/** 食べる時間帯の名前。 */
export const SLOT_LABEL: Readonly<Record<EatSlot, string>> = { breakfast: '朝', lunch: '昼', snack: '間食', dinner: '夕' };

/** 設定の4つの札。 */
export type SetTab = 'goal' | 'body' | 'time' | 'allergy';
export const SET_TABS: readonly { id: SetTab; label: string; art: string }[] = [
  { id: 'goal', label: '目的', art: 'flag' },
  { id: 'body', label: 'からだ', art: 'scale' },
  { id: 'time', label: '時間', art: 'clock' },
  { id: 'allergy', label: 'アレルギー', art: 'egg' },
];

// ---------------------------------------------------------------------------
// 絵
// ---------------------------------------------------------------------------

/** 「食べた物」の、id と名前の違う絵。ここにない物は、id と同じ名前の絵を使う。 */
export const QUICK_ART: Readonly<Record<string, string>> = {
  school: 'dinner',
  set_meal: 'dinner',
  rice_set: 'rice',
  cereal: 'granola',
  fruit: 'apple',
  latte: 'coffee',
  nuts: 'almond',
  udon: 'noodle_white',
};
export const quickArt = (id: string): string => QUICK_ART[id] ?? id;

/** アレルギーの品目の、id と名前の違う絵。 */
export const ALLERGEN_ART: Readonly<Partial<Record<AllergenId, string>>> = { wheat: 'bread', buckwheat: 'noodle_soba', soy: 'soybeans', yam: 'nagaimo' };
export const allergenArt = (id: AllergenId): string => ALLERGEN_ART[id] ?? id;

/** 札に入る、短い名前。ここにない品目は、そのままの名前。 */
const ALLERGEN_SHORT: Readonly<Partial<Record<AllergenId, string>>> = {
  peanut: '落花生',
  cashew: 'カシュー',
  kiwi: 'キウイ',
  macadamia: 'マカダミア',
};
export const allergenShort = (a: { id: AllergenId; name: string }): string => ALLERGEN_SHORT[a.id] ?? a.name;

/** このモードだけで使う、ほかの絵（食べる時間の太陽と月）。 */
export const TIME_ART = { day: 'sun', night: 'moon' } as const;

// ---------------------------------------------------------------------------
// 家族のしるし
// ---------------------------------------------------------------------------

export interface Mark {
  /** 名前のはじめの1文字（同じ字ではじまる人がいれば、2文字）。 */
  initial: string;
  /** その人の色（CSS の値）。 */
  color: string;
}

/** 家族の人数の上限と同じ数の色（personal.css）。 */
const COLORS = 6;

export function marksOf(members: readonly Pick<Member, 'id' | 'nickname'>[]): Map<string, Mark> {
  const chars = members.map((m) => [...m.nickname.normalize('NFC')]);
  return new Map(
    members.map((m, i) => {
      const same = chars.some((c, j) => j !== i && c[0] === chars[i][0]);
      return [m.id, { initial: chars[i].slice(0, same ? 2 : 1).join('') || '？', color: `var(--m${(i % COLORS) + 1})` }];
    }),
  );
}

/** 体に合わせられる人（乳児は、献立の食事を食べない）。 */
export const eatsWithUs = (m: Pick<Member, 'ageBand'>): boolean => m.ageBand !== 'infant';

/** 名前だけで、女性か男性かがはっきり分かる呼び方。ほかの人は、選んでもらう。 */
export function guessSex(nickname: string): Sex | null {
  const name = nickname.trim();
  if (/^(ママ|お?母さん|お?かあさん|ばあば|おばあちゃん)$/.test(name)) return 'female';
  if (/^(パパ|お?父さん|お?とうさん|じいじ|おじいちゃん)$/.test(name)) return 'male';
  return null;
}

// ---------------------------------------------------------------------------
// 数
// ---------------------------------------------------------------------------

/** いまの日本の時刻（0〜24。12時半は 12.5）。日本には夏時間がなく、いつも9時間早い。 */
export const japanHour = (now: Date = new Date()): number => (now.getUTCHours() + 9 + now.getUTCMinutes() / 60) % 24;

/** kcal は、10 きざみで出す（食品の表からの目安なので、1の位までは分からない）。 */
export const kcalText = (kcal: number): string => (Math.round(kcal / 10) * 10).toLocaleString('ja-JP');

export const kgText = (kg: number): string => kg.toFixed(1);

/** 時刻（12 → 12:00）。 */
export const hourText = (hour: number): string => `${hour}:00`;

export interface Ring {
  /** 食べた分（目安を 1 とする。1 で止める）。 */
  eaten: number;
  /** 食べた分と、このあとの分（1 で止める）。 */
  all: number;
}

/** 1日の輪。目安を超えても、輪は1周で止める（責めない）。 */
export function ringOf(day: Pick<PersonDay, 'eaten' | 'ahead' | 'target'>): Ring {
  const part = (kcal: number) => Math.min(1, Math.max(0, kcal / day.target));
  return { eaten: part(day.eaten.kcal), all: part(day.eaten.kcal + day.ahead.kcal) };
}

// ---------------------------------------------------------------------------
// 家族1人ずつ
// ---------------------------------------------------------------------------

export interface Person {
  member: Member;
  mark: Mark;
  /** 今日の輪。まだ体に合わせていない人は 'empty'。 */
  ring: Ring | 'empty';
}

/** 献立の食事を食べる家族（乳児のほか）と、その今日の輪。 */
export function peopleOf(state: AppState, catalog: Catalog, hour: number): Person[] {
  const marks = marksOf(state.household.members);
  return state.household.members.filter(eatsWithUs).map((member) => ({
    member,
    mark: marks.get(member.id) as Mark,
    ring: isPersonal(member) ? ringOf(personDay(state, catalog, member, state.today, hour)) : 'empty',
  }));
}

/** その食事で食べた物の絵（献立なら料理の絵、選んだ物ならその絵）。食べない・まだ決めていないなら、ない。 */
export function slotArt(slot: Pick<SlotDay, 'foods' | 'dishes'>, catalog: Catalog): string[] {
  const names = slot.foods.flatMap((id) => (id === 'plan' ? (slot.dishes[0] ? dishArt(slot.dishes[0], catalog) : []) : [quickArt(id)]));
  // 献立のほかの物も食べた日は、それぞれの絵を1つずつ。
  const one = slot.foods.map((id) => (id === 'plan' ? (slot.dishes[0] ? dishArt(slot.dishes[0], catalog)[0] : undefined) : quickArt(id)));
  return [...new Set(slot.foods.length > 1 ? one.filter((n): n is string => !!n) : names)];
}

/** その食事で食べる物の名前（読み上げ）。 */
export function slotNames(slot: Pick<SlotDay, 'kind' | 'foods' | 'dishes'>, catalog: Catalog): string {
  if (slot.kind === 'unset') return 'まだ選んでいません';
  if (slot.kind === 'off') return '食べない時間';
  if (slot.kind === 'none') return '食べない';
  return slot.foods.map((id) => (id === 'plan' ? slot.dishes.map((d) => d.name).join('・') : (catalog.quick.get(id)?.name ?? id))).join('・');
}
