// 体に合わせる（パーソナル）：身長・体重・年齢・動く量・目的から、1日に必要な量と、夕食の1人分の大きさを計算する。
//
// 数字は「日本人の食事摂取基準（2025年版）」（厚生労働省。https://www.mhlw.go.jp/stf/newpage_44138.html）から。
// 人によって、1日の量は 200kcal くらい違う。どれも目安で、診断や治療には使わない（docs は DESIGN.md 3-22）。
import type { Activity, AgeBand, Body, Care, EatHours, EatSlot, EatWindow, Eaten, Goal, Household, ISODate, Member, Sex } from './types';
import { SERVING_WEIGHT } from './types';
import { addDays, diffDays, isISODate } from './dates';

export const SEXES: readonly Sex[] = ['female', 'male'];
export const ACTIVITIES: readonly Activity[] = ['low', 'normal', 'high'];
export const GOALS: readonly Goal[] = ['keep', 'slim', 'build', 'health'];
export const CARES: readonly Care[] = ['early', 'mid', 'late', 'nursing'];
export const EAT_HOURS: readonly EatHours[] = [12, 10, 8];

// ---------------------------------------------------------------------------
// 食事摂取基準の表
// ---------------------------------------------------------------------------

interface AgeRow {
  /** この年齢まで（その年齢を含む）。 */
  to: number;
  /** 区分のまんなかの年齢（大人の式で、平均の体格の人を計算するとき）。 */
  mid?: number;
  /** 参照体位 [身長cm, 体重kg]。 */
  size: Record<Sex, [number, number]>;
  /** 基礎代謝基準値 kcal/kg/日。 */
  bmrPerKg: Record<Sex, number>;
  /** 身体活動レベル。小さい子と75歳以上は、ない区分がある（ないときは、近い区分の値）。 */
  pal: Record<Activity, number>;
  /** 育つ分 kcal/日。 */
  growth: Record<Sex, number>;
  /** たんぱく質の推奨量 g/日。 */
  protein: Record<Sex, number>;
  /** たんぱく質の目標量の下限（エネルギーに占める割合）。 */
  proteinFrom: number;
  /** 食物繊維の目標量 g/日（これ以上）。 */
  fiber: Record<Sex, number>;
  /** 食塩の目標量 g/日（これ未満）。 */
  salt: Record<Sex, number>;
}

const fm = (female: number, male: number): Record<Sex, number> => ({ female, male });
const size = (female: [number, number], male: [number, number]): Record<Sex, [number, number]> => ({ female, male });
const pal = (low: number, normal: number, high: number): Record<Activity, number> => ({ low, normal, high });

const AGE_TABLE: readonly AgeRow[] = [
  { to: 2, size: size([84.6, 11.0], [85.8, 11.5]), bmrPerKg: fm(59.7, 61.0), pal: pal(1.35, 1.35, 1.35), growth: fm(15, 20), protein: fm(20, 20), proteinFrom: 0.13, fiber: fm(8, 8), salt: fm(2.5, 3.0) },
  { to: 5, size: size([103.2, 16.1], [103.6, 16.5]), bmrPerKg: fm(52.2, 54.8), pal: pal(1.45, 1.45, 1.45), growth: fm(10, 10), protein: fm(25, 25), proteinFrom: 0.13, fiber: fm(8, 8), salt: fm(3.5, 3.5) },
  { to: 7, size: size([118.3, 21.9], [119.5, 22.2]), bmrPerKg: fm(41.9, 44.3), pal: pal(1.35, 1.55, 1.75), growth: fm(20, 15), protein: fm(30, 30), proteinFrom: 0.13, fiber: fm(9, 10), salt: fm(4.5, 4.5) },
  { to: 9, size: size([130.4, 27.4], [130.4, 28.0]), bmrPerKg: fm(38.3, 40.8), pal: pal(1.4, 1.6, 1.8), growth: fm(30, 25), protein: fm(40, 40), proteinFrom: 0.13, fiber: fm(11, 11), salt: fm(5.0, 5.0) },
  { to: 11, size: size([144.0, 36.3], [142.0, 35.6]), bmrPerKg: fm(34.8, 37.4), pal: pal(1.45, 1.65, 1.85), growth: fm(30, 40), protein: fm(50, 45), proteinFrom: 0.13, fiber: fm(13, 13), salt: fm(6.0, 6.0) },
  { to: 14, size: size([155.1, 47.5], [160.5, 49.0]), bmrPerKg: fm(29.6, 31.0), pal: pal(1.5, 1.7, 1.9), growth: fm(25, 20), protein: fm(55, 60), proteinFrom: 0.13, fiber: fm(16, 17), salt: fm(6.5, 7.0) },
  { to: 17, size: size([157.7, 51.9], [170.1, 59.7]), bmrPerKg: fm(25.3, 27.0), pal: pal(1.55, 1.75, 1.95), growth: fm(10, 10), protein: fm(55, 65), proteinFrom: 0.13, fiber: fm(18, 19), salt: fm(6.5, 7.5) },
  { to: 29, mid: 23.5, size: size([158.0, 51.0], [172.0, 63.0]), bmrPerKg: fm(22.1, 23.7), pal: pal(1.5, 1.75, 2.0), growth: fm(0, 0), protein: fm(50, 65), proteinFrom: 0.13, fiber: fm(18, 20), salt: fm(6.5, 7.5) },
  { to: 49, mid: 39.5, size: size([158.5, 53.3], [171.8, 70.0]), bmrPerKg: fm(21.9, 22.5), pal: pal(1.5, 1.75, 2.0), growth: fm(0, 0), protein: fm(50, 65), proteinFrom: 0.13, fiber: fm(18, 22), salt: fm(6.5, 7.5) },
  { to: 64, mid: 57, size: size([156.4, 54.0], [169.7, 69.1]), bmrPerKg: fm(20.7, 21.8), pal: pal(1.5, 1.75, 2.0), growth: fm(0, 0), protein: fm(50, 65), proteinFrom: 0.14, fiber: fm(18, 22), salt: fm(6.5, 7.5) },
  { to: 74, mid: 69.5, size: size([152.2, 52.6], [165.3, 64.4]), bmrPerKg: fm(20.7, 21.6), pal: pal(1.5, 1.7, 1.9), growth: fm(0, 0), protein: fm(50, 60), proteinFrom: 0.15, fiber: fm(18, 21), salt: fm(6.5, 7.5) },
  { to: Infinity, mid: 80, size: size([148.3, 49.3], [162.0, 61.0]), bmrPerKg: fm(20.7, 21.5), pal: pal(1.4, 1.7, 1.7), growth: fm(0, 0), protein: fm(50, 60), proteinFrom: 0.15, fiber: fm(17, 20), salt: fm(6.5, 7.5) },
];

const rowOf = (age: number): AgeRow => AGE_TABLE.find((r) => age <= r.to) ?? AGE_TABLE[AGE_TABLE.length - 1];

/** ここから大人として計算する（計算の式・目的・食べる時間）。 */
export const ADULT_AGE = 18;
/** ここから、食べる時間は12時間だけにする（やせと筋肉の減りを防ぐため、このアプリで決めた）。 */
const SENIOR_AGE = 65;
const CARE_KCAL: Record<Care, number> = { early: 50, mid: 250, late: 450, nursing: 350 };
const CARE_PROTEIN: Record<Care, number> = { early: 0, mid: 5, late: 25, nursing: 20 };

/** 大人1人分（料理の材料の量）は、1日 2,300kcal くらいの人の量と考える（18〜64歳の男女の、ふつうの必要量の平均が 2,325）。 */
const REFERENCE_KCAL = 2300;
/**
 * 夕食は、1日の量の約3割。1年分の献立で計算すると、ごはんが、ふつうの茶わん（4歳で約100g・女の人で約180g・男の人で約220g）に
 * なり、スマートミールの「ちゃんと」（450〜650kcal・ごはん150〜180g）・「しっかり」（650〜850kcal・170〜220g）とも合う。
 */
const DINNER_SHARE = 0.27;
/** 朝を食べない日は、1日の量のうち朝の2割を、ほかの食事に分ける（1 ÷ 0.8）。 */
const BREAKFAST_SHARE = 0.2;
/** 減らす割合（ダイエット）。100kcal 減らすと、長い目で約2kg 減る（食事摂取基準の計算）。 */
const SLIM = 0.88;
/** 筋トレのたんぱく質（体重1kgあたり g）。1.62g より多くとっても、増え方は変わらない（49の研究のまとめ）。 */
const BUILD_PROTEIN = 1.6;

// ---------------------------------------------------------------------------
// 入れられる範囲と、はじめの値
// ---------------------------------------------------------------------------

export interface BodyRange {
  age: [number, number];
  height: [number, number];
  weight: [number, number];
}

/** 年齢の区分ごとの、選べる範囲（乳児は、体に合わせない）。 */
export const BODY_RANGE: Record<Exclude<AgeBand, 'infant'>, BodyRange> = {
  preschool: { age: [1, 5], height: [65, 130], weight: [6, 40] },
  child: { age: [6, 12], height: [95, 180], weight: [13, 90] },
  teen: { age: [12, 18], height: [120, 205], weight: [22, 140] },
  adult: { age: [18, 99], height: [120, 210], weight: [30, 200] },
};

export function bodyRangeOf(band: AgeBand): BodyRange | null {
  return band === 'infant' ? null : BODY_RANGE[band];
}

/** その年齢の区分。いまの区分に入る年齢なら、そのまま（12歳は小学生と中高生、18歳は中高生と大人の、どちらにもいる）。 */
export function bandAt(age: number, band: AgeBand): AgeBand {
  const range = bodyRangeOf(band);
  if (!range || (age >= range.age[0] && age <= range.age[1])) return band;
  return age <= 5 ? 'preschool' : age <= 12 ? 'child' : age <= 18 ? 'teen' : 'adult';
}

const FIRST_AGE: Record<Exclude<AgeBand, 'infant'>, number> = { preschool: 4, child: 9, teen: 15, adult: 40 };

/** その年齢・性別の、平均的な身長と体重（つまみの、はじめの位置）。 */
export function usualSize(age: number, sex: Sex): { heightCm: number; weightKg: number } {
  const [h, w] = rowOf(age).size[sex];
  return { heightCm: Math.round(h), weightKg: Math.round(w * 2) / 2 };
}

/** つまみの、はじめの位置で作る体の情報（乳児は null）。 */
export function firstBody(band: AgeBand, sex: Sex, today: ISODate): Body | null {
  if (band === 'infant') return null;
  const age = FIRST_AGE[band];
  return { sex, age, ageOn: today, ...usualSize(age, sex), activity: 'normal', goal: 'keep' };
}

const between = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));

/** 年齢の区分が変わったときなどに、範囲に収める（目的と食べる時間も、選べる物に直す）。 */
export function fitBody(body: Body, band: AgeBand): Body | undefined {
  const range = bodyRangeOf(band);
  if (!range) return undefined;
  const next: Body = {
    ...body,
    age: Math.round(between(body.age, range.age)),
    heightCm: Math.round(between(body.heightCm, range.height)),
    weightKg: Math.round(between(body.weightKg, range.weight) * 10) / 10,
  };
  if (next.care && !canCare(next)) delete next.care;
  if (!next.care) delete next.careOn;
  if (!goalChoices(next).includes(next.goal)) next.goal = 'keep';
  if (next.goal !== 'slim') delete next.slimKg;
  const window = next.window && fitWindow(next, next.window);
  if (window) next.window = window;
  else delete next.window;
  return next;
}

// ---------------------------------------------------------------------------
// 1日に必要な量
// ---------------------------------------------------------------------------

export const bmiOf = (body: Pick<Body, 'heightCm' | 'weightKg'>): number => body.weightKg / (body.heightCm / 100) ** 2;

/** 目標とする BMI の範囲（大人だけ。子どもは、体つきで判断しない）。 */
export function bmiRange(age: number): [number, number] | null {
  if (age < ADULT_AGE) return null;
  return age < 50 ? [18.5, 24.9] : age < 65 ? [20, 24.9] : [21.5, 24.9];
}

/** ちょうどよい体重の範囲（kg。大人だけ）。 */
export function weightRange(body: Pick<Body, 'age' | 'heightCm'>): [number, number] | null {
  const range = bmiRange(body.age);
  const m2 = (body.heightCm / 100) ** 2;
  return range && [Math.ceil(range[0] * m2 * 10) / 10, Math.floor(range[1] * m2 * 10) / 10];
}

/** 国立健康・栄養研究所の式（大人の基礎代謝 kcal/日）。 */
const formula = (sex: Sex, weightKg: number, heightCm: number, age: number): number =>
  ((0.0481 * weightKg + 0.0234 * heightCm - 0.0138 * age - (sex === 'male' ? 0.4235 : 0.9708)) * 1000) / 4.186;

/**
 * 何もしなくても使う量（基礎代謝）kcal/日。
 * 平均の体格の人では国の基準値と同じになるようにして、体格がちがう分を式で直す（式のままだと、65歳からの女の人で1割ほど
 * 少なく出る。少なすぎる方が危ない）。
 */
export function bmrOf(body: Body): number {
  const row = rowOf(body.age);
  const [height, weight] = row.size[body.sex];
  const usual = row.bmrPerKg[body.sex] * weight;
  if (row.mid) return (usual * formula(body.sex, body.weightKg, body.heightCm, body.age)) / formula(body.sex, weight, height, row.mid);
  // 子どもは、体重で計算する。平均から大きく離れた体重では合わなくなるので、範囲を区切る。
  return (usual * between(body.weightKg, [weight * 0.75, weight * 1.4])) / weight;
}

/** 1日に使う量 kcal（いまの体重のままでいられる量）。 */
export function needOf(body: Body): number {
  const row = rowOf(body.age);
  const base = bmrOf(body) * row.pal[body.activity] + row.growth[body.sex];
  return base + (body.care ? CARE_KCAL[body.care] : 0);
}

/** 1日の目安 kcal（目的に合わせた量。50 きざみ）。 */
export function targetOf(body: Body): number {
  return Math.round((needOf(body) * (body.goal === 'slim' ? SLIM : 1)) / 50) * 50;
}

export interface Zone {
  /** これ以上（g）。 */
  from: number;
  /** これ以下（g）。上がない物は、ない。 */
  to?: number;
}

/** 1日の目安の範囲（g）。食事摂取基準の目標量。 */
export function zonesOf(body: Body): Record<'protein' | 'fat' | 'carb' | 'veg' | 'fiber' | 'salt', Zone> {
  const row = rowOf(body.age);
  const kcal = targetOf(body);
  // たんぱく質は、量を減らす人も減らさない（いまの体重のままでいられる量から計算する）。
  const care = body.care ? CARE_PROTEIN[body.care] : 0;
  const least = Math.max(row.protein[body.sex] + care, (needOf(body) * row.proteinFrom) / 4);
  const protein = body.goal === 'build' ? Math.max(least, BUILD_PROTEIN * body.weightKg) : least;
  return {
    protein: { from: protein, to: Math.max((needOf(body) * 0.2) / 4, protein * 1.25) },
    fat: { from: (kcal * 0.2) / 9, to: (kcal * 0.3) / 9 },
    carb: { from: (kcal * 0.5) / 4, to: (kcal * 0.65) / 4 },
    // 野菜の 350g は大人の目標（健康日本21）。子どもは、食べる量に合わせて減らす。
    veg: { from: body.age >= ADULT_AGE ? 350 : Math.min(350, (350 * kcal) / REFERENCE_KCAL) },
    fiber: { from: body.care ? 18 : row.fiber[body.sex] },
    salt: { from: 0, to: row.salt[body.sex] },
  };
}

// ---------------------------------------------------------------------------
// 選べる目的・食べる時間（安全のための決まり）
// ---------------------------------------------------------------------------

/** 妊娠・授乳を選べる人。 */
export const canCare = (body: Pick<Body, 'sex' | 'age'>): boolean => body.sex === 'female' && body.age >= 15 && body.age < 60;

/** やせている（目標とする範囲の下）か。 */
const thin = (body: Body, kg = body.weightKg): boolean => {
  const range = bmiRange(body.age);
  return !!range && bmiOf({ heightCm: body.heightCm, weightKg: kg }) < range[0];
};

/** その人が選べる目的。ダイエットは、減らしても（3%）やせすぎにならない大人だけ。妊娠・授乳中と18歳より下には出さない。 */
export function goalChoices(body: Body): Goal[] {
  if (body.age < ADULT_AGE) return ['keep'];
  return GOALS.filter((g) => (g !== 'slim' || (!body.care && !thin(body, body.weightKg * (1 - FIRST_LOSS)))) && (g !== 'build' || !body.care));
}

/** その人が選べる、食べる時間の長さ。やせている人・妊娠・授乳中・18歳より下は選べない。65歳からは12時間だけ。 */
export function eatHourChoices(body: Body): EatHours[] {
  if (body.age < ADULT_AGE || body.care || thin(body)) return [];
  return body.age >= SENIOR_AGE ? [12] : [...EAT_HOURS];
}

/** 食べる量・回数を減らす物か。 */
const cutsDown = (body: Pick<Body, 'goal' | 'window'>): boolean => body.goal === 'slim' || (!!body.window && body.window.hours < 12);

/**
 * 持病・薬・摂食障害がないかを確かめてから始める物か：食べる量・回数を減らす物と、たんぱく質を増やす物（筋トレ。腎臓の病気の人は、
 * たんぱく質をひかえることがある）。
 */
export const needsCheck = (body: Pick<Body, 'goal' | 'window'>): boolean => cutsDown(body) || body.goal === 'build';

/** もう確かめた人か（1人に1度だけ聞く）。印のない前からの記録では、量・回数を減らす物を選んでいる人には、もう聞いてある。 */
export const wasChecked = (body: Pick<Body, 'goal' | 'window' | 'checked'>): boolean => !!body.checked || cutsDown(body);

/** 減量のめやすで減らす割合。 */
const FIRST_LOSS = 0.03;

/** ダイエットをはじめたときの体重。控えのない前からの記録では、いちばん重かった記録（めやすが、きつくならないように）。 */
const slimStart = (body: Body): number => body.slimKg ?? Math.max(body.weightKg, ...(body.weights ?? []).map((w) => w.kg));

/**
 * 減量のめやす（はじめたときの体重の3%減。約半年で）。健診の数値がよくなり始める量。
 * ちょうどよい体重の範囲より下には、しない。
 */
export const slimWeight = (body: Body): number => Math.max(weightRange(body)?.[0] ?? 0, Math.round(slimStart(body) * (1 - FIRST_LOSS) * 10) / 10);

/** 夕食（19時ごろ）が必ず入るように、終わりは 19〜22時。 */
const END_RANGE: [number, number] = [19, 22];
const FIRST_START: Record<EatHours, number> = { 12: 7, 10: 10, 8: 12 };

export const firstWindow = (hours: EatHours): EatWindow => ({ start: FIRST_START[hours], hours });

/** 食べる時間を、選べる範囲に直す（選べない人は undefined）。 */
export function fitWindow(body: Body, w: EatWindow): EatWindow | undefined {
  const choices = eatHourChoices(body);
  if (choices.length === 0) return undefined;
  const hours = choices.includes(w.hours) ? w.hours : choices[0];
  return { start: between(Math.round(w.start), [END_RANGE[0] - hours, END_RANGE[1] - hours]), hours };
}

/** 食べる時間に、朝が入らないか（始まりが9時よりあと）。 */
export const windowSkipsBreakfast = (w: EatWindow | undefined): boolean => !!w && w.start > 9;

/**
 * 朝を食べない人か（食べる時間に入らない、または、いつもの朝を「食べない」にした）。
 * date：その日は、どうだったか（そのあとで変わった回数が奇数なら、いまと逆）。なければ、いま。
 */
export function skipsBreakfast(body: Body | undefined, date?: ISODate): boolean {
  if (!body) return false;
  const now = windowSkipsBreakfast(body.window) || body.usual?.breakfast?.foods.length === 0;
  const turns = date ? (body.breakfastTurns ?? []).filter((d) => d > date).length : 0;
  return turns % 2 === 1 ? !now : now;
}

// ---------------------------------------------------------------------------
// 夕食の1人分
// ---------------------------------------------------------------------------

/** 1食の量の倍率（朝を食べない人は、残りの食事が少し多くなる）。 */
const mealBoost = (body: Body, date?: ISODate): number => (skipsBreakfast(body, date) ? 1 / (1 - BREAKFAST_SHARE) : 1);

/** 夕食のめやす kcal（date：過ぎた日の分を数えるとき）。 */
export const dinnerKcal = (body: Body, date?: ISODate): number => targetOf(body) * mealBoost(body, date) * DINNER_SHARE;

/**
 * 1人分の大きさ（大人1人分を 1 とする。0.1 きざみ）。体の情報があれば必要な量から、なければ年齢の区分から。
 * 筋トレの人は、おかず（たんぱく質）を増やして、その分ごはんを減らす。date：過ぎた日の分を数えるとき。
 */
export function portionOf(member: Pick<Member, 'ageBand' | 'body'>, date?: ISODate): number {
  const { body, ageBand } = member;
  if (!body || ageBand === 'infant') return SERVING_WEIGHT[ageBand];
  const m = (targetOf(body) * mealBoost(body, date)) / REFERENCE_KCAL + (body.goal === 'build' ? 0.15 : 0);
  return Math.round(between(m, [0.3, 1.8]) * 10) / 10;
}

/** 体に合わせて計算している人か。 */
export const isPersonal = <T extends Pick<Member, 'ageBand' | 'body'>>(m: T): m is T & { body: Body } => !!m.body && m.ageBand !== 'infant';

/** 体に合わせている人が、1人でもいる家族か。 */
export const hasPersonal = (household: Pick<Household, 'members'>): boolean => household.members.some(isPersonal);

// ---------------------------------------------------------------------------
// 日がたったとき・読み込みの検査
// ---------------------------------------------------------------------------

/** 食べた記録を残す日数。 */
export const LOG_DAYS = 35;

/**
 * ageOn から1年たつごとに、年齢を1つ足す（幼児 → 小学生 → 中高生 → 大人の区分も進める。古い食べた記録も片づける）。
 * 変わらなければ、同じ物を返す。
 */
export function ageMember(member: Member, today: ISODate): Member {
  const { body } = member;
  if (!body) return member;
  let { age, ageOn } = body;
  while (diffDays(today, ageOn) >= 365) {
    age += 1;
    ageOn = addDays(ageOn, 365);
  }
  const old = Object.keys(body.log ?? {}).filter((d) => diffDays(today, d) > LOG_DAYS);
  if (age === body.age && old.length === 0) return member;
  const next: Body = { ...body, age, ageOn };
  if (old.length > 0) next.log = Object.fromEntries(Object.entries(body.log ?? {}).filter(([d]) => !old.includes(d)));
  if (age === body.age) return { ...member, body: next };
  if (age < ADULT_AGE) next.sizeOn = body.sizeOn ?? body.ageOn;
  if (body.care) next.careOn = body.careOn ?? body.ageOn;
  const ageBand = bandAt(age, member.ageBand);
  // 65歳になったときなど、選べなくなった目的と時間は直す。
  return { ...member, ageBand, body: noteBody(body, fitBody(next, ageBand) ?? next, today) };
}

export const GOAL_LABEL: Readonly<Record<Goal, string>> = { keep: 'いまのまま', slim: 'ダイエット', build: '筋トレ', health: '健康' };

/**
 * 体重や年齢が変わって、選べなくなった目的・食べる時間を戻したときの、ひとこと（変わらなければ、空）。
 * 例：「目的は「いまのまま」、食べる時間は「なし」に戻しました。」
 */
export function backNote(chosen: Body, fitted: Body): string {
  const goal = chosen.goal !== fitted.goal ? `目的は「${GOAL_LABEL[fitted.goal]}」` : '';
  const hours = chosen.window && chosen.window.hours !== fitted.window?.hours ? (fitted.window?.hours ?? 0) : null;
  const time = hours === null ? '' : hours === 0 ? '食べる時間は「なし」に戻しました。' : `食べる時間は${hours}時間にしました。`;
  if (!goal) return time;
  return hours === 0 ? `${goal}、${time}` : `${goal}に戻しました。${time}`;
}

/** 年齢を進めた日に、家族に知らせること（なければ、空）。直した目的・時間と、育つ人の身長・体重のこと。 */
export function agedNote(before: Member, after: Member): string {
  if (!before.body || !after.body || before.body.age === after.body.age) return '';
  const back = backNote(before.body, after.body);
  const size = after.body.age < ADULT_AGE ? '身長と体重も、新しくしてください。' : '';
  return back || size ? `${after.nickname}の年齢を1つ進めました。${back}${size}` : '';
}

// ---------------------------------------------------------------------------
// しばらくたったら、確かめること
// ---------------------------------------------------------------------------

/**
 * 妊娠・授乳の時期を、もう一度聞くまでの日数。妊娠中は、健診と同じ4週間ごと（時期が変わると、必要な量が 200kcal ずつ変わる）。
 * 時期は、日数だけでは決められない（いつ選んだかは、人によって違う）ので、アプリが進めずに、本人に聞く。
 */
const CARE_DAYS: Record<Care, number> = { early: 28, mid: 28, late: 28, nursing: 84 };
/** 育つ人の身長・体重を、もう一度見てもらうまでの日数（約半年）。 */
const SIZE_DAYS = 180;

/** 本人の画面で、確かめてほしいこと：check＝はじめる前の確かめ、care＝妊娠・授乳の時期、size＝身長と体重。なければ null。 */
export type BodyAsk = 'check' | 'care' | 'size';

export function askOf(body: Body, today: ISODate): BodyAsk | null {
  if (needsCheck(body) && !wasChecked(body)) return 'check';
  if (body.care && diffDays(today, body.careOn ?? body.ageOn) >= CARE_DAYS[body.care]) return 'care';
  if (body.age < ADULT_AGE && diffDays(today, body.sizeOn ?? body.ageOn) >= SIZE_DAYS) return 'size';
  return null;
}

// ---------------------------------------------------------------------------
// いつもの物と、過ぎた日
// ---------------------------------------------------------------------------

/** その日に当てはまる、いつもの物（決めた日より前には、当てはめない）。食べる時間に朝が入らない人の朝は、いつも「食べない」。 */
export function usualOn(body: Body, slot: EatSlot, date: ISODate): Eaten | undefined {
  if (slot === 'breakfast' && windowSkipsBreakfast(body.window)) return { foods: [] };
  const usual = body.usual?.[slot];
  return usual && (!usual.from || usual.from <= date) ? usual : undefined;
}

/**
 * 過ぎた日の、記録のない食事を、その日の記録にしておく（いつもの物や食べる時間を変えても、過ぎた日は変わらないように）。
 * otherwise：いつもの物も決めていなかった日に入れる物（なければ、何も入れない）。
 */
export function keepPast(body: Body, slot: EatSlot, today: ISODate, otherwise?: Eaten): Body {
  const oldest = addDays(today, -LOG_DAYS);
  const log = { ...body.log };
  for (let d = body.ageOn > oldest ? body.ageOn : oldest; d < today; d = addDays(d, 1)) {
    if (log[d]?.[slot]) continue;
    const was = usualOn(body, slot, d) ?? otherwise;
    if (was) log[d] = { ...log[d], [slot]: { foods: [...was.foods], ...(was.size ? { size: was.size } : {}) } };
  }
  return Object.keys(log).length > 0 ? { ...body, log } : body;
}

/**
 * 体の情報を保存する前に、控えを付ける（画面は、いつもここを通して保存する）。
 * - ダイエットをはじめたときの体重（めやすの線は、ここから）。
 * - 妊娠・授乳の時期を選んだ日（しばらくたったら、もう一度聞く）。
 * - 「はじめる前に」に答えたこと（やめたあとで、また始めるときには聞かない）。
 * - 食べる時間を変えて、朝を食べるかどうかが変わったら、過ぎた日の朝は、そのときのまま残す。
 * - 朝を食べるかどうかが変わった日（過ぎた日の量は、前の大きさのまま数える。その日のうちに戻したら、変えなかったのと同じ）。
 */
export function noteBody(prev: Body | undefined, next: Body, today: ISODate): Body {
  const { slimKg, careOn, breakfastTurns: _, ...rest } = next;
  let out: Body = rest;
  if (prev && wasChecked(prev)) out.checked = true;
  if (next.goal === 'slim') out.slimKg = prev?.goal === 'slim' ? (slimKg ?? slimStart(prev)) : next.weightKg;
  // 控えのない前からの記録では、体を入れた日に選んだとみる。
  if (next.care) out.careOn = next.care === prev?.care ? (careOn ?? prev.ageOn) : today;
  if (prev && windowSkipsBreakfast(prev.window) !== windowSkipsBreakfast(next.window)) {
    const { log } = keepPast({ ...prev, log: next.log }, 'breakfast', today, { foods: ['plan'] });
    if (log) out = { ...out, log };
  }
  const turns = (prev?.breakfastTurns ?? []).filter((d) => d > addDays(today, -LOG_DAYS));
  if (prev && skipsBreakfast(prev) !== skipsBreakfast(next)) {
    const at = turns.indexOf(today);
    if (at >= 0) turns.splice(at, 1);
    else turns.push(today);
  }
  if (turns.length > 0) out.breakfastTurns = turns;
  return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumIn = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isOneOf = (v: unknown, list: readonly unknown[]): boolean => list.includes(v);
const isDate = (v: unknown): boolean => typeof v === 'string' && isISODate(v);
const isMeals = (v: unknown): boolean =>
  isRecord(v) &&
  Object.entries(v).every(
    ([slot, e]) =>
      ['breakfast', 'lunch', 'snack', 'dinner'].includes(slot) &&
      isRecord(e) &&
      Array.isArray(e.foods) &&
      e.foods.every((f) => typeof f === 'string') &&
      (e.size === undefined || e.size === 's' || e.size === 'l') &&
      (e.from === undefined || isDate(e.from)),
  );

/** 読み込んだ体の情報の形が正しいか（ないのは、よい）。 */
export function isBody(v: unknown): v is Body {
  if (!isRecord(v)) return false;
  return (
    isOneOf(v.sex, SEXES) &&
    isNumIn(v.age, 1, 120) &&
    isDate(v.ageOn) &&
    isNumIn(v.heightCm, 50, 250) &&
    isNumIn(v.weightKg, 3, 400) &&
    isOneOf(v.activity, ACTIVITIES) &&
    isOneOf(v.goal, GOALS) &&
    (v.sizeOn === undefined || isDate(v.sizeOn)) &&
    (v.slimKg === undefined || isNumIn(v.slimKg, 3, 400)) &&
    (v.checked === undefined || v.checked === true) &&
    (v.careOn === undefined || isDate(v.careOn)) &&
    (v.breakfastTurns === undefined || (Array.isArray(v.breakfastTurns) && v.breakfastTurns.every(isDate))) &&
    (v.window === undefined || (isRecord(v.window) && isNumIn(v.window.start, 0, 23) && isOneOf(v.window.hours, EAT_HOURS))) &&
    (v.care === undefined || isOneOf(v.care, CARES)) &&
    (v.rice === undefined || isNumIn(v.rice, 0, 3)) &&
    (v.quiet === undefined || v.quiet === true) &&
    (v.usual === undefined || isMeals(v.usual)) &&
    (v.log === undefined || (isRecord(v.log) && Object.entries(v.log).every(([d, m]) => isDate(d) && isMeals(m)))) &&
    (v.weights === undefined || (Array.isArray(v.weights) && v.weights.every((w) => isRecord(w) && isDate(w.date) && isNumIn(w.kg, 3, 400))))
  );
}
