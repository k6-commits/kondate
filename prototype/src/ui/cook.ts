// 料理モードの決まり：料理ごとのページ（材料 → 手順 → できあがり）、タイマー、どこまで進んだかの覚え書き（この端末だけ。
// 家族の記録には入れない）。描くのは components/CookSheet.tsx、時間が来たときの音は alarm.ts。
import type { AppState, Catalog, CookingRecipe, ISODate, PlannedMeal } from '../engine';
import { isISODate, recipeOfDish, recipesOfMeal } from '../engine';
import { hasRecipe, stripMeal } from './lib';
import { COOK_STORAGE_KEY } from './storage';
import { shortDishName } from './world';

/** 何を作るか。date：献立の日。date が null なら、献立に入れる前に見ている1品（dishId）。 */
export interface CookTarget {
  date: ISODate | null;
  /** はじめに見せる料理（date があるときは、なければ主菜）。 */
  dishId: string | null;
}

/** 動いている（または、時間が来て、まだ止めていない）タイマー。 */
export interface CookTimer {
  date: ISODate | null;
  dishId: string;
  /** 何番目の手順か（0から）。同じ手順のタイマーは1つだけ。 */
  step: number;
  /** 料理の短い名前（ほかの画面にも出す）。 */
  name: string;
  /** 終わる時刻（ミリ秒）。画面を閉じても、開き直しても、残りはここから数える。 */
  endsAt: number;
}

export interface CookSession {
  date: ISODate | null;
  /** 今見ている料理。 */
  dishId: string;
  /** 料理ごとの今のページ（0＝材料、1〜＝手順、最後＝できあがり）。ない料理は 0。 */
  pages: Record<string, number>;
  timers: CookTimer[];
}

/** 時間が来たあと、知らせを残しておく長さ（これより前に終わったタイマーは、開き直したときに消す）。 */
export const TIMER_KEEP_MS = 60 * 60_000;
/** 鳴らし続ける長さ。 */
export const RING_MS = 30_000;

// ---------------------------------------------------------------------------
// ページ
// ---------------------------------------------------------------------------

/** いちばん後ろのページ（できあがり）の番号。 */
export function lastPage(recipe: CookingRecipe): number {
  return recipe.steps.length + 1;
}

/** その料理の今のページ（手順の数が変わっていても、はみ出さない）。 */
export function pageOf(session: Pick<CookSession, 'pages'>, recipe: CookingRecipe): number {
  const p = session.pages[recipe.dishId] ?? 0;
  return Math.min(Math.max(0, Math.trunc(p)), lastPage(recipe));
}

export function isDone(session: Pick<CookSession, 'pages'>, recipe: CookingRecipe): boolean {
  return pageOf(session, recipe) === lastPage(recipe);
}

/** その日の献立。 */
export function cookMeal(state: AppState, date: ISODate | null): PlannedMeal | null {
  return date === null ? null : (state.meals.find((m) => m.date === date) ?? null);
}

/** 作る料理の作り方（献立の日なら主菜・副菜・汁物。献立に入れる前なら1品）。 */
export function cookRecipes(state: AppState, catalog: Catalog, session: Pick<CookSession, 'date' | 'dishId'>): CookingRecipe[] {
  if (session.date === null) {
    const r = recipeOfDish(state, catalog, session.dishId);
    return r ? [r] : [];
  }
  const meal = cookMeal(state, session.date);
  return meal ? recipesOfMeal(state, catalog, meal) : [];
}

/**
 * 料理モードを開く。前に開いていた続きがあれば（同じ日で、まだ終わっていなければ）、そこから。動いているタイマーは、
 * ほかの日のものも、そのまま続ける。作る料理がなければ null。
 */
export function openCook(prev: CookSession | null, state: AppState, catalog: Catalog, target: CookTarget): CookSession | null {
  const probe = { date: target.date, dishId: target.dishId ?? '' };
  const recipes = cookRecipes(state, catalog, probe);
  if (recipes.length === 0) return null;
  const same = !!prev && prev.date === target.date && recipes.some((r) => r.dishId in prev.pages);
  const pages = same ? prev.pages : {};
  const timers = prev?.timers ?? [];
  // ぜんぶ終わっていれば、はじめから。
  const finished = recipes.every((r) => isDone({ pages }, r));
  const dishId = recipes.find((r) => r.dishId === target.dishId)?.dishId ?? (same && !finished ? recipes.find((r) => r.dishId === prev.dishId)?.dishId : undefined);
  return { date: target.date, dishId: dishId ?? recipes[0].dishId, pages: finished ? {} : pages, timers };
}

/** 画面の名前（#cook）だけで開いたときに作る料理：今日の献立（なければ、次の献立）。 */
export function defaultCookTarget(state: AppState, catalog: Catalog): CookTarget | null {
  const meal = stripMeal(state);
  return meal && hasRecipe(state, catalog, meal) ? { date: meal.date, dishId: null } : null;
}

// ---------------------------------------------------------------------------
// タイマー
// ---------------------------------------------------------------------------

type TimerPlace = Pick<CookTimer, 'date' | 'dishId' | 'step'>;

export function sameTimer(a: TimerPlace, b: TimerPlace): boolean {
  return a.date === b.date && a.dishId === b.dishId && a.step === b.step;
}

export function startTimer(session: CookSession, recipe: CookingRecipe, step: number, now: number): CookSession {
  const minutes = recipe.steps[step]?.minutes;
  if (!minutes) return session;
  const timer: CookTimer = { date: session.date, dishId: recipe.dishId, step, name: shortDishName(recipe.name), endsAt: now + minutes * 60_000 };
  return { ...session, timers: [...session.timers.filter((t) => !sameTimer(t, timer)), timer] };
}

export function stopTimer(session: CookSession, timer: TimerPlace): CookSession {
  return { ...session, timers: session.timers.filter((t) => !sameTimer(t, timer)) };
}

/** 1分のばす。もう時間が来ていれば、今から1分。 */
export function extendTimer(session: CookSession, timer: TimerPlace, now: number): CookSession {
  return {
    ...session,
    timers: session.timers.map((t) => (sameTimer(t, timer) ? { ...t, endsAt: Math.max(t.endsAt, now) + 60_000 } : t)),
  };
}

/** タイマーを動かしている手順を開く（ほかの日の料理なら、その日の料理モードに移る）。 */
export function goToTimer(session: CookSession, timer: CookTimer): CookSession {
  const pages = session.date === timer.date ? session.pages : {};
  return { ...session, date: timer.date, dishId: timer.dishId, pages: { ...pages, [timer.dishId]: timer.step + 1 } };
}

/** 残りの時間の書き方（「3:00」「12:05」「1:30:00」）。端数の秒は切り上げ、過ぎたら「0:00」。 */
export function clockText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** 読み上げのための残りの時間（「残り2分30秒」）。 */
export function clockLabel(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  if (total === 0) return '時間です';
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `残り${m > 0 ? `${m}分` : ''}${s > 0 ? `${s}秒` : ''}`;
}

/** 時間が来てから、たった時間（1分たつまでは空）。 */
export function overText(ms: number): string {
  const over = Math.floor(-ms / 60_000);
  return over >= 1 ? `${over}分すぎました` : '';
}

/** 次に鳴らし始める・鳴らし終える時刻まで（ミリ秒）と、今、鳴らすか。 */
export function ringState(timers: readonly CookTimer[], now: number): { ringing: boolean; next: number | null } {
  const ringing = timers.some((t) => t.endsAt <= now && now < t.endsAt + RING_MS);
  const marks = timers.flatMap((t) => [t.endsAt, t.endsAt + RING_MS]).filter((x) => x > now);
  return { ringing, next: marks.length > 0 ? Math.min(...marks) - now : null };
}

// ---------------------------------------------------------------------------
// 覚え書き（localStorage）
// ---------------------------------------------------------------------------

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDate = (v: unknown): v is ISODate | null => v === null || (typeof v === 'string' && isISODate(v));

function parseTimer(v: unknown, now: number): CookTimer | null {
  if (!isRecord(v) || !isDate(v.date) || typeof v.dishId !== 'string' || typeof v.name !== 'string') return null;
  if (typeof v.step !== 'number' || !Number.isInteger(v.step) || v.step < 0) return null;
  if (typeof v.endsAt !== 'number' || !Number.isFinite(v.endsAt) || now - v.endsAt > TIMER_KEEP_MS) return null;
  return { date: v.date, dishId: v.dishId, step: v.step, name: v.name, endsAt: v.endsAt };
}

/** 覚え書きを読む。形が違えば null（はじめから）。ずっと前に終わったタイマーは捨てる。 */
export function parseCook(raw: string | null, now: number): CookSession | null {
  if (!raw) return null;
  try {
    const d: unknown = JSON.parse(raw);
    if (!isRecord(d) || !isDate(d.date) || typeof d.dishId !== 'string' || !isRecord(d.pages) || !Array.isArray(d.timers)) return null;
    const pages = Object.fromEntries(Object.entries(d.pages).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1])));
    return { date: d.date, dishId: d.dishId, pages, timers: d.timers.map((t) => parseTimer(t, now)).filter((t): t is CookTimer => t !== null) };
  } catch {
    return null;
  }
}

export function readCook(now = Date.now()): CookSession | null {
  try {
    return parseCook(window.localStorage.getItem(COOK_STORAGE_KEY), now);
  } catch {
    return null;
  }
}

export function writeCook(session: CookSession | null): void {
  try {
    if (session) window.localStorage.setItem(COOK_STORAGE_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(COOK_STORAGE_KEY);
  } catch {
    // 保存できなくても、画面を開いているあいだは動く。
  }
}
