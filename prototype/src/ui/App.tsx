// きめとく（仮）プロトタイプの画面。状態は localStorage（使えなくても動く）。日付は［翌日へ進む］で動かす（デモ）か、
// 試用モード（本物の日付で進める）では、日本時間の今日に合わせて進める（開いたとき・画面に戻ったとき・1分ごと）。
// エンジンとマスタは src/engine/index.ts と src/data/index.ts からだけ使う。
// 本番の版（isLive。ホーム画面に置く版 'pwa' と、スマホアプリ 'native'）：デモ（デモの家族・［翌日へ進む］・上の帯のプランの
// 切り替え・「ためしに」の例）はなく、日付はいつも本物の日付で進める。はじめての起動では、はじめの画面を出す。
// 新しい版の知らせ・ホーム画面への追加・「データを残す」の依頼は、ホーム画面に置く版だけ（PWA のことは src/pwa からだけ使う）。
// 端末の機能（戻るボタン・共有・保存の控え）は、端末に入れるアプリだけ（src/device からだけ使う）。
// Mac のアプリの広い窓では、トークを左に、ほかの画面を右に並べる（split。見た目は mac.css）。
import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type {
  Action,
  AppState,
  Body,
  Catalog,
  CountryId,
  Exclusion,
  FridgeChoice,
  FridgeDish,
  Household,
  ISODate,
  Member,
  OnboardingInput,
  PlannedMeal,
  WorldSettings,
} from '../engine';
import {
  addDays,
  advanceDay,
  applyAction,
  backNote,
  buildShoppingLists,
  createInitialState,
  decideFridge,
  droppedMealsText,
  extraSlotsOf,
  fitBody,
  followDinner,
  formatJa,
  handleUserText,
  isExtraDinner,
  isPersonal,
  noteBody,
  portionOf,
  slotAmount,
  weekStartOf,
  weekdayOf,
} from '../engine';
import { DEMO_ONBOARDING, defaultCatalog } from '../data';
import { BACK_LEVEL, useDeviceBack } from '../device/back';
import type { NoticeTarget } from '../device';
import { forDevice, onMac } from '../device';
import type { AppTarget } from '../pwa';
import {
  APP_TARGET,
  applyUpdate,
  isIos,
  isLineInAppBrowser,
  isStandalone,
  listenInstallPrompt,
  registerServiceWorker,
  requestPersistentStorage,
} from '../pwa';
import { AiReader, PWA_OSUSUME_API, PWA_PARSE_API, prepareAiCommands, readableByRules } from './ai';
import type { AiMode, AiReading } from './ai';
import {
  CATCH_UP_INTERVAL_MS,
  adultsOf,
  catchUpText,
  catchUpTo,
  clockAheadText,
  cls,
  firstLine,
  formerSender,
  importAheadText,
  isLive,
  japanToday,
  nobodyEats,
  nobodyEatsOn,
  planToast,
  pushedText,
} from './lib';
import { STORAGE_KEY, clearStored, parseStoredState, readStoredRaw, readUiPrefs, writeStoredState, writeUiPrefs } from './storage';
import type { ClockMode, UiPrefs } from './storage';
import { defaultCookTarget, goToTimer, openCook, readCook, sameTimer, stopTimer, writeCook } from './cook';
import type { CookSession, CookTarget, CookTimer } from './cook';
import { REFUSED_TEXT, decidedText } from './fridge';
import type { FridgeStep } from './fridge';
import type { OsusumeStep } from './osusume';
import { useAlarm } from './useCook';
import type { NoticePrefs } from './notices';
import { NOTICE_DENIED_TOAST, useNotices } from './useNotices';
import { useFridge } from './useFridge';
import { useOsusume } from './useOsusume';
import { eatsWithUs, exclusionName, japanHour, keepExclusions, marksOf } from './personal';
import type { AllergyDraft, SetTab } from './personal';
import { countryDays, newStamps, stampToast, worldToast } from './world';
import { AboutPanel } from './components/AboutPanel';
import { joined } from './components/Breaks';
import { CookSheet } from './components/CookSheet';
import { CookTimers } from './components/CookTimers';
import { HouseholdSheet } from './components/HouseholdSheet';
import type { HouseholdChange } from './components/HouseholdSheet';
import { Hanko, Icon } from './components/Icon';
import { Nav } from './components/Nav';
import type { NavScreen } from './components/Nav';
import { NoticeCard } from './components/Notices';
import { Onboarding } from './components/Onboarding';
import { FridgeSheet } from './components/FridgeSheet';
import { OsusumeSheet } from './components/OsusumeSheet';
import { PassportSheet } from './components/PassportSheet';
import { PersonSetSheet } from './components/PersonSetSheet';
import { PersonSheet } from './components/PersonSheet';
import { PlateSheet } from './components/PlateSheet';
import { ShoppingSheet } from './components/ShoppingSheet';
import { Talk } from './components/Talk';
import { UpdateBanner } from './components/UpdateBanner';
import { WeekSheet } from './components/WeekSheet';
import { Welcome, installGuide } from './components/Welcome';
import { WorldSheet } from './components/WorldSheet';

/** 画面の名前（ハッシュ）。ASCII だけ。claude.ai が使う名前（settings など）は使わない。 */
export type Route =
  | 'talk'
  | 'week'
  | 'shopping'
  | 'household'
  | 'osusume'
  | 'osusume-cards'
  | 'osusume-week'
  | 'fridge'
  | 'fridge-dishes'
  | 'world'
  | 'passport'
  | 'person'
  | 'person-set'
  | 'plate'
  | 'cook'
  | 'start';
export const ROUTES: readonly Route[] = [
  'talk',
  'week',
  'shopping',
  'household',
  'osusume',
  'osusume-cards',
  'osusume-week',
  'fridge',
  'fridge-dishes',
  'world',
  'passport',
  'person',
  'person-set',
  'plate',
  'cook',
  'start',
];

function readRoute(): Route {
  try {
    const h = window.location.hash.replace(/^#/, '');
    return (ROUTES as readonly string[]).includes(h) ? (h as Route) : 'talk';
  } catch {
    return 'talk';
  }
}

/** デモの家族ですぐ始まった状態。開始日は今日を含む週の月曜日。 */
export function demoState(catalog: Catalog, today: ISODate): AppState {
  return createInitialState(DEMO_ONBOARDING, catalog, weekStartOf(today));
}

/** このブラウザに記録を保存できないときの知らせ（本物の日付で試しているときに、一度だけ）。 */
export const SAVE_FAILED_TOAST = 'このブラウザには保存できません。ページを閉じると、家族と記録が消えます。';
/** 同じ知らせの、本番の版（ホーム画面に置く版と、スマホアプリ）の言い方。 */
export const SAVE_FAILED_TOAST_PWA = 'この端末に保存できません。アプリを閉じると、家族と記録が消えます。';

/** 通知を受け取ることにした・しないことにしたときの知らせ（スマホアプリ。はじめの1回だけ出す札）。 */
export const NOTICE_ACCEPTED_TOAST = '通知で知らせます。時刻は［家族と設定］で変えられます。';
export const NOTICE_DECLINED_TOAST = '通知は、［家族と設定］でいつでも入れられます。';

/** 広い画面（styles.css の @media (min-width: 900px) と同じ幅）。案内を左に常に出す。Mac のアプリでは、案内の代わりに、画面を横に並べる。 */
export const WIDE_QUERY = '(min-width: 900px)';

function wideMedia(): MediaQueryList | null {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_QUERY) : null;
  } catch {
    return null;
  }
}

function subscribeWide(onChange: () => void): () => void {
  const mq = wideMedia();
  if (!mq) return () => {};
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }
  // 古いブラウザは addListener だけを持つ。
  mq.addListener?.(onChange);
  return () => mq.removeListener?.(onChange);
}

const isWide = (): boolean => wideMedia()?.matches ?? false;

/** 広い画面か。幅が変わると描き直す（matchMedia がない環境では false）。 */
function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, isWide, () => false);
}

/** トークの上に重なる画面か（料理モードは、アプリ全体の上に重なるので別）。 */
const isSheet = (r: Route): boolean => r !== 'talk' && r !== 'start' && r !== 'cook';

/** 「今週のおすすめ」の3つの画面（希望を選ぶ → 3枚のカード → 1週間の中身）。 */
const OSUSUME_STEPS = { osusume: 'wish', 'osusume-cards': 'cards', 'osusume-week': 'week' } as const satisfies Partial<Record<Route, OsusumeStep>>;
type OsusumeRoute = keyof typeof OSUSUME_STEPS;
const isOsusume = (r: Route): r is OsusumeRoute => r in OSUSUME_STEPS;
const osusumeRoute = (step: OsusumeStep): OsusumeRoute => (step === 'wish' ? 'osusume' : step === 'cards' ? 'osusume-cards' : 'osusume-week');

/** 「いまある物で作る」の2つの画面（家にある食材を選ぶ → 作れる料理）。 */
const FRIDGE_STEPS = { fridge: 'foods', 'fridge-dishes': 'dishes' } as const satisfies Partial<Record<Route, FridgeStep>>;
type FridgeRoute = keyof typeof FRIDGE_STEPS;
const isFridge = (r: Route): r is FridgeRoute => r in FRIDGE_STEPS;

/** 家族1人ずつに合わせる画面（本人の画面・その設定・盛りつけ）。 */
const PERSON_ROUTES = ['person', 'person-set', 'plate'] as const satisfies readonly Route[];
type PersonRoute = (typeof PERSON_ROUTES)[number];
const isPerson = (r: Route): r is PersonRoute => (PERSON_ROUTES as readonly Route[]).includes(r);

/** ほかの画面から開いて、［戻る］で元の画面に戻る画面（今週のおすすめ・いまある物で作る・世界の料理・料理パスポート・本人の画面・料理モード）。 */
type OverRoute = OsusumeRoute | FridgeRoute | PersonRoute | 'world' | 'passport' | 'cook';
const isOver = (r: Route): r is OverRoute => isOsusume(r) || isFridge(r) || isPerson(r) || r === 'world' || r === 'passport' || r === 'cook';
/** ［戻る］の行き先が決まっている画面（開いた道すじによらない）。 */
const PARENT: Partial<Record<Route, OsusumeRoute | FridgeRoute>> = {
  'osusume-cards': 'osusume',
  'osusume-week': 'osusume-cards',
  'fridge-dishes': 'fridge',
};

const NO_TIMERS: readonly CookTimer[] = [];

/** 知らせを出しておく長さ。長い文は、読み終わるまで（1文字あたり0.11秒）。 */
const toastMs = (text: string): number => Math.max(3600, text.length * 110);

/** 今フォーカスのある要素（なければ null）。シートや案内を閉じたときに、ここへ戻す。 */
function focusedElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const el = document.activeElement;
  return el instanceof HTMLElement && el !== document.body ? el : null;
}

/** 画面に出ているか（display: none の中や hidden でない）。CSS のない環境（テスト）では、出ている扱い。 */
function isShown(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    if (n.hidden) return false;
    try {
      if (window.getComputedStyle(n).display === 'none') return false;
    } catch {
      // 調べられなければ、出ている扱い。
    }
  }
  return true;
}

/** フォーカスを移せる要素か（ページの中にあり、inert の中になく、画面に出ている）。 */
function focusable(e: Element | null): e is HTMLElement {
  return e instanceof HTMLElement && e.isConnected && !e.closest('[inert]') && isShown(e);
}

/** 今フォーカスが、使える要素にあるか（BODY や、隠れた・inert の要素にあるときは false）。 */
function hasUsableFocus(): boolean {
  const now = document.activeElement;
  return !!now && now !== document.body && focusable(now);
}

/**
 * シートや案内を閉じたあと、開いたときのボタンにフォーカスを戻す。そのボタンがもうない・隠れているときは、fallbacks の
 * 最初に使える要素へ。ほかの要素にフォーカスがあるとき（閉じる前に別の所を押した）は動かさない。
 */
function restoreFocus(ref: { current: HTMLElement | null }, fallbacks: string[]): void {
  const el = ref.current;
  ref.current = null;
  if (typeof document === 'undefined' || hasUsableFocus()) return;
  const target = [el, ...fallbacks.map((s) => document.querySelector<HTMLElement>(s))].find(focusable);
  target?.focus();
}

/** 広い画面で左に出る案内の見出し（tabindex=-1）。幅が広がって重ねた案内が閉じたら、ここへフォーカスを移す。 */
const ABOUT_COL_HEADING = '.about-col .about-title';

/** 広い画面で出ない所（styles.css・shell.css の @media (min-width: 900px) と、幅が広がると閉じる重ねた案内）。 */
const HIDDEN_WHEN_WIDE = '.about-toggle, .demo-hint, .about-overlay';

/** 狭い画面で出ない所（左の案内）。 */
const HIDDEN_WHEN_NARROW = '.about-col';

/** 狭い画面で、左の案内にあったフォーカスの行き先（「?」、初回設定の見出し、はじめの画面の見出しの順）。 */
const NARROW_FOCUS_TARGETS = ['.about-toggle', '.phone .ob-title', '.phone .welcome-title'];

/**
 * 新しい版の知らせを［あとで］で閉じたあとのフォーカスの行き先（ホーム画面に置く版）。開いているシートの見出し、初回設定・
 * はじめの画面の見出し、トークでは知らせのすぐ下にある上の帯の、最初に押せるボタンの順。
 */
const AFTER_UPDATE_LATER_TARGETS = ['.phone .sheet-title', '.phone .ob-title', '.phone .welcome-title', '.phone .demo-bar button'];

/**
 * フォーカスが BODY に落ちているときだけ、selectors の順に、最初に使える要素へフォーカスを移す（同じ selector に当たる
 * 要素が複数あれば、隠れていない・押せる最初のもの）。ほかの所にフォーカスがあれば動かさない。
 */
function focusFirst(selectors: string[]): void {
  if (typeof document === 'undefined' || hasUsableFocus()) return;
  for (const s of selectors) {
    const target = [...document.querySelectorAll<HTMLElement>(s)].find(
      (e) => focusable(e) && !(e instanceof HTMLButtonElement && e.disabled),
    );
    if (target) {
      target.focus();
      return;
    }
  }
}

/**
 * 作り直しのあとも残った、自分で替えた日・特売で替えた日（エンジンの regenerate_week は、まだ安全・旬なら残す）。
 * 知らせの文を、トークの返事「自分で替えた日（…）は、そのままです」とそろえるために使う。
 */
function keptChangedDays(before: AppState, after: AppState): ISODate[] {
  return before.meals
    .filter((m) => m.date >= before.today && m.status === 'planned' && (m.changedBy === 'user' || m.changedBy === 'sale'))
    .filter((m) => after.meals.some((n) => n.date === m.date && n.changedBy === m.changedBy && n.dishIds.join('|') === m.dishIds.join('|')))
    .map((m) => m.date);
}

/** 自分で替えた日が残ったときの、知らせの続き。 */
function keptText(before: AppState, after: AppState): string {
  const kept = keptChangedDays(before, after);
  return kept.length > 0 ? `自分で替えた日（${kept.map(formatJa).join('・')}）は、そのままです。` : '';
}

/**
 * 家族の変更で作り直した日（keepSafe の作り直しのあと、料理が変わった、今日以降の日）。
 * raku は、家族が決めたラク日（今日は無理・自分で選んだラク日）のまま料理だけを替えた日（エンジンの rakuRedone）。
 */
function redoneDays(before: AppState, after: AppState): { redone: ISODate[]; raku: ISODate[] } {
  const changed = after.meals
    .filter((m) => m.date >= after.today && m.status === 'planned')
    .filter((m) => {
      const old = before.meals.find((b) => b.date === m.date);
      return !old || old.dishIds.join('|') !== m.dishIds.join('|');
    });
  const userRaku = (m: { kind: string; changedBy?: string } | undefined) => !!m && m.kind === 'raku' && m.changedBy === 'user';
  const isRaku = (m: (typeof changed)[number]) => userRaku(m) && userRaku(before.meals.find((b) => b.date === m.date));
  return { redone: changed.filter((m) => !isRaku(m)).map((m) => m.date), raku: changed.filter(isRaku).map((m) => m.date) };
}

/** 作り直しで外した日（献立の曜日でない日に自分で足した夕食が、今の家族に出せなくなったとき。エンジンの regenerate_week）。 */
function droppedMeals(before: AppState, after: AppState): PlannedMeal[] {
  return before.meals.filter((m) => m.date >= before.today && m.status === 'planned' && !after.meals.some((n) => n.date === m.date));
}

/**
 * 家族の変更の知らせの続き。トークの返事（エンジンの regenerate_week の keepSafe）の1行目と同じ言い方にする：
 * 「11/11(水)は、家族の変更に合わせて作り直しました。11/9(月)は、ラク日のまま料理を替えました。ほかの日は、そのままです。」
 * 週が2つ作り直されたときは、日をまとめて1つの文にする。
 */
function familyRedoText(redone: ISODate[], raku: ISODate[], dropped: string): string {
  if (redone.length === 0 && raku.length === 0 && !dropped) return '家族の変更に当たる料理はないので、献立はそのままです。人数と買い物リストは直しました。';
  const a = redone.length > 0 ? `${redone.map(formatJa).join('・')}は、家族の変更に合わせて作り直しました。` : '';
  const b = raku.length > 0 ? `${raku.map(formatJa).join('・')}は、ラク日のまま料理を替えました。` : '';
  return `${a}${b}${dropped}ほかの日は、そのままです。`;
}

/**
 * その週に、作り直せる献立の日があるか（エンジンの regenerate_week と同じ考え方）。
 * みんな外で食べる日（家で食べる人がいない日）は、エンジンが作り直さずに残すので数えない
 * （その日しか残っていなければ、作り直さずに買い物リストだけを直す）。
 * 献立の曜日でない日に自分で足した夕食も、今の家族に出せるか確かめ直すので、数える。
 */
function hasDaysToPlan(s: AppState, weekStart: ISODate): boolean {
  const todayMeal = s.meals.find((m) => m.date === s.today);
  const todayFixed = !!todayMeal && (todayMeal.status === 'cooked' || todayMeal.status === 'skipped');
  const from = weekStart > s.today ? weekStart : todayFixed ? addDays(s.today, 1) : s.today;
  const end = addDays(weekStart, 6);
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const extra = s.meals.some((m) => m.date === d && m.status === 'planned' && isExtraDinner(s.household.settings, m));
    if ((extra || s.household.settings.dinnerWeekdays.includes(weekdayOf(d))) && !nobodyEatsOn(s, d)) return true;
  }
  return false;
}

/**
 * 今週（と、もうある来週）の献立を、今の家族に合わせて作り直す。keepSafe：出せる料理は残し、人数と買い物だけを直す。
 * 設定からの作り直しは、家族の書き込みではないので、エンジンが足す「献立を作り直す」の発言は残さない（送った人も付けない）。
 */
function replan(state: AppState, catalog: Catalog, chat: AppState['chat'], keepSafe: boolean): { state: AppState; regenerated: boolean } {
  let s = state;
  let regenerated = false;
  const thisWeek = weekStartOf(s.today);
  const nextWeek = addDays(thisWeek, 7);
  const weeks = [thisWeek, ...(s.meals.some((m) => weekStartOf(m.date) === nextWeek) ? [nextWeek] : [])];
  for (const w of weeks) {
    if (!hasDaysToPlan(s, w)) continue;
    s = applyAction(s, catalog, { type: 'regenerate_week', weekStart: w, ...(keepSafe ? { keepSafe: true } : {}) }).state;
    regenerated = true;
  }
  if (!regenerated) s = { ...s, shopping: buildShoppingLists(s, catalog) };
  const before = new Set(chat.map((m) => m.id));
  return { state: { ...s, chat: s.chat.filter((m) => m.from !== 'user' || before.has(m.id)) }, regenerated };
}

/** これからの日の、朝ごはん・お弁当・お昼を作る量（食べる人の体・時間・いつもの昼で変わる）。変わったら、買い物も直す。 */
function extraAmounts(s: AppState): string {
  const slots = extraSlotsOf(s.household);
  const days = s.meals.filter((m) => m.date >= s.today).map((m) => m.date);
  return JSON.stringify([...new Set([s.today, ...days])].map((date) => slots.map((slot) => slotAmount(s.household, slot, date).servings)));
}

/** 5分ごとに丸めた時刻（1分ごとに描き直さないように）。 */
const fiveMinutes = (hour: number): number => Math.floor(hour * 12) / 12;

export interface AppProps {
  catalog?: Catalog;
  /** 日本時間の今日（テストで差し替える）。 */
  todayFn?: () => ISODate;
  /** 日本時間の、いまの時刻（0〜24。テストで差し替える）。 */
  hourFn?: () => number;
  ai?: AiReader;
  /**
   * アプリの版（既定はこのビルドの版 APP_TARGET。テストで差し替える）。本番の版（'pwa' と 'native'）だけ、はじめの画面と、
   * 試用の記録の［LINE などで送る］を出す。新しい版の知らせと「データを残す」の依頼は 'pwa' だけ。
   */
  target?: AppTarget;
}

export function App(props: AppProps) {
  const [generation, setGeneration] = useState(0);
  const target = props.target ?? APP_TARGET;
  return (
    <ErrorBoundary
      target={target}
      onReset={() => {
        clearStored();
        setGeneration((g) => g + 1);
      }}
    >
      <KimetokuApp key={generation} {...props} target={target} />
    </ErrorBoundary>
  );
}

/**
 * 「データを残す」の依頼（ホーム画面に置く版で、家族の初回設定を終えたとき）。結果は使わない。失敗しても投げない
 * （ブラウザが断っても、ふだんどおり保存はする）。
 */
function askToKeepData(): void {
  try {
    void Promise.resolve(requestPersistentStorage()).catch(() => undefined);
  } catch {
    // 頼めなくても、続ける。
  }
}

/** 開いている所の判定（ホーム画面から・iPhone・LINE の中）。投げたら false（はじめの画面を壊さない）。 */
function safeCheck(check: () => boolean): boolean {
  try {
    return check() === true;
  } catch {
    return false;
  }
}

function KimetokuApp({ catalog = defaultCatalog, todayFn = japanToday, hourFn = japanHour, ai: aiProp, target = APP_TARGET }: AppProps) {
  const pwa = target === 'pwa';
  const live = isLive(target);
  const aiRef = useRef<AiReader | null>(null);
  // 本番の版は、同じサイトの Netlify の関数（/api/parse・/api/osusume）を使う（スマホアプリは、端末の機能でそのサイトに頼む）。
  // 使えるかを起動時に1回聞き、主催者が鍵を入れていなければ、ルールと計算だけで動く。claude.ai の Claude（window.claude）は
  // 使わない。
  if (!aiRef.current) {
    aiRef.current = aiProp ?? new AiReader(live ? { parseApi: PWA_PARSE_API, osusumeApi: PWA_OSUSUME_API, probe: true, host: () => undefined } : {});
  }
  const ai = aiRef.current;
  const aiStatus = useSyncExternalStore(ai.subscribe, ai.getSnapshot, ai.getSnapshot);

  const [initial] = useState(() => {
    const raw = readStoredRaw();
    const stored = parseStoredState(raw);
    const prefs = readUiPrefs();
    // 本番の版で、前の版の［翌日へ進む］のデモとして保存した記録（デモの家族など）は開かない。はじめの
    // 画面から、自分の家族を設定してもらう（その記録は消さずに残し、自分の家族を設定したときに置き換わる）。
    const demoLeftover = live && !!stored && prefs.clock === 'demo';
    // 本物の日付で進めるのは、保存した記録から再開するときだけ（記録がなくデモで始めるときは、［翌日へ進む］のデモ）。
    // 本番の版は、いつも本物の日付。
    const clock: ClockMode = live || (stored && prefs.clock === 'calendar') ? 'calendar' : 'demo';
    return {
      state: stored && !demoLeftover ? stored : demoState(catalog, todayFn()),
      prefs,
      clock,
      // デモの残りも、保存されている文字列として覚える（ほかのタブが保存した記録と取り違えて、読み直さないように）。
      raw: stored ? raw : null,
      // 本番の版で、まだ自分の家族を保存していない（はじめての起動・デモの残り）なら、はじめの画面を出す。
      welcome: live && (!stored || demoLeftover),
    };
  });
  /**
   * はじめの画面を出しているか（本番の版だけ）。このあいだ、記録は保存しない（裏にあるデモの家族を保存すると、
   * 次に開いたときにデモで始まってしまう）。自分の家族の設定を終えるか、デモを始めたら閉じる。
   */
  const [welcome, setWelcome] = useState<boolean>(initial.welcome);
  const [state, setState] = useState<AppState>(initial.state);
  const stateRef = useRef(state);
  /**
   * このタブが最後に読んだ・保存した記録の文字列。保存されている文字列がこれと違えば、同じページを開いたほかのタブが
   * あとから保存したということ（adoptStored で読み直す）。
   */
  const savedRaw = useRef<string | null>(initial.raw);
  const initialPrefs = initial.prefs;
  /** 日付の進め方。ref は、イベント（画面に戻った・1分ごと）の中で今の値を読むため（setClock で両方を変える）。 */
  const [clock, setClockState] = useState<ClockMode>(initial.clock);
  const clockRef = useRef<ClockMode>(initial.clock);
  const [senders, setSenders] = useState<Record<string, string>>(() => initialPrefs.senders ?? {});
  const [senderPref, setSenderPref] = useState<string | undefined>(initialPrefs.sender);
  const [aiMode, setAiMode] = useState<AiMode>(initialPrefs.aiMode ?? 'auto');
  /** 案内（このプロトタイプについて）を一度でも開いたか。まだなら、スマホ幅でデモの操作に「試し方を見る」を出す。 */
  const [aboutSeen, setAboutSeen] = useState<boolean>(initialPrefs.aboutSeen ?? false);
  /** 通知の設定（スマホアプリだけ）。まだ決めていなければ undefined（トークの上に、受け取るかを聞く札を出す）。 */
  const [noticePrefs, setNoticePrefs] = useState<NoticePrefs | undefined>(initialPrefs.notices);
  const [marks, setMarks] = useState<Record<string, 'ai' | 'rules'>>({});
  const [route, setRoute] = useState<Route>(readRoute);
  const [weekParam, setWeekParam] = useState<ISODate | null>(null);
  /** 今週の献立を開いたときに、はじめに見せる日（トークの上の帯から開いたとき）。 */
  const [weekDay, setWeekDay] = useState<ISODate | null>(null);
  /** その日を見せるように頼んだ回数（並べているときは、今週の献立を開いたまま、ほかの日へ送る）。 */
  const [weekJump, setWeekJump] = useState(0);
  const [shoppingParam, setShoppingParam] = useState<ISODate | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  /** 料理モード：見ている料理・進んだ所・動いているタイマー（この端末だけの覚え書き。開き直しても続きから）。 */
  const [cook, setCook] = useState<CookSession | null>(() => {
    const saved = initial.welcome ? null : readCook();
    // 前の日の続きは開かない（タイマーが動いていれば、その分だけ残す）。
    return saved && saved.date !== null && saved.date < initial.state.today && saved.timers.length === 0 ? null : saved;
  });
  /** 本人の画面で見ている人と、設定で開いている札。 */
  const [personId, setPersonId] = useState<string | null>(null);
  const [setTab, setSetTab] = useState<SetTab>('goal');
  /** いまの時刻（5分ごと。食べた分の数え方と、食べる時間の点に使う）。 */
  const [hour, setHour] = useState(() => fiveMinutes(hourFn()));
  const hourRef = useRef(hourFn);
  hourRef.current = hourFn;
  /** 料理モードの下にある画面（［戻る］で、そのまま続きが見えるように、開いたままにしておく）。 */
  const [under, setUnder] = useState<Route>('talk');
  /** ［戻る］で戻る画面（世界の料理・料理パスポート・料理モードを開く前の画面を、開いた順に）。 */
  const trail = useRef<Route[]>([]);
  /** まだ料理パスポートで見ていない、新しいスタンプの国（パスポートを開いたときに、押す動きを付ける）。 */
  const [justNow, setJustNow] = useState<CountryId[]>([]);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const busyRef = useRef(false);
  const toastSeq = useRef(0);
  const toastRegion = useRef<HTMLDivElement>(null);
  /** 家族や記録を丸ごと入れ替えた回数（はじめからの設定・リセット・読み込み・家族を外す）。読み取り中に変わったら、その結果は使わない。 */
  const epochRef = useRef(0);
  /** 設定の画面で選んでいる途中のアレルギー（［決める］を押さずに離れても、足した物は保存する）。 */
  const allergyDraft = useRef<AllergyDraft | null>(null);
  const keepAllergyRef = useRef<(early?: boolean) => void>(() => undefined);
  const routeRef = useRef(route);
  routeRef.current = route;
  const sheetReturn = useRef<HTMLElement | null>(null);
  const aboutReturn = useRef<HTMLElement | null>(null);
  const cookReturn = useRef<HTMLElement | null>(null);

  const broad = useWide();
  const mac = onMac();
  // 広い画面では案内が左に出ているので、重ねて開く案内は出さない（開いたまま幅が広がったら閉じる）。Mac のアプリでは、いつも重ねて開く。
  const wide = broad && !mac;
  const aboutVisible = aboutOpen && !wide;
  useEffect(() => {
    if (!wide) return;
    setAboutOpen(false);
    setAboutSeen(true);
  }, [wide]);

  const adults = adultsOf(state.household.members);
  const senderId = adults.find((m) => m.id === senderPref)?.id ?? adults[0]?.id ?? '';
  const senderRef = useRef(senderId);
  senderRef.current = senderId;

  useEffect(() => {
    ai.start();
  }, [ai]);

  /** 保存する画面の覚え書き（送った人は、今のトークにあるメッセージの分だけ残す）。 */
  const uiPrefsNow = (): UiPrefs => {
    const ids = new Set(state.chat.map((m) => m.id));
    const kept = Object.fromEntries(Object.entries(senders).filter(([id]) => ids.has(id)));
    return { sender: senderPref, aiMode, senders: kept, aboutSeen, clock, notices: noticePrefs };
  };

  /** 記録をこのブラウザに保存できなかったか（サイトのデータを止めている・プライベートブラウズ など）。 */
  const [saveFailed, setSaveFailed] = useState(false);
  const saveWarned = useRef(false);
  useEffect(() => {
    // はじめの画面のあいだは保存しない（何も選ばずに閉じたら、次に開いたときも、はじめの画面から）。
    if (welcome) return;
    // 本番の版：日付の進め方などの覚え書きを、記録より先に書く。同じ端末のほかの窓（Android のホーム画面の
    // アプリと Chrome のタブ）は、記録が書き換わった知らせを受けて、そのとき保存されている進め方を読む。記録より後に書くと、
    // はじめの画面の窓が古い「デモ」を読んで書き戻し、本物の日付の試用が、次に開いたときに［翌日へ進む］のデモになる。
    if (live) writeUiPrefs(uiPrefsNow());
    const ok = writeStoredState(state);
    savedRaw.current = readStoredRaw();
    setSaveFailed(!ok);
    // 本物の日付で試している家族には、一度だけ知らせる（ページを閉じると、1週間の家族と記録が消えるため）。
    if (!ok && clockRef.current === 'calendar' && !saveWarned.current) {
      saveWarned.current = true;
      showToast(live ? SAVE_FAILED_TOAST_PWA : SAVE_FAILED_TOAST);
    }
  }, [state, welcome]);

  // ホーム画面に置く版：サービスワーカーを登録し、新しい版が使えるようになったら知らせる（自分では読み直さない）。
  // ［あとで］を押したら、次に開くまで出さない。登録は1回だけ（開発時の StrictMode で effect が2回走っても）。
  const [updateReady, setUpdateReady] = useState(false);
  const updateLater = useRef(false);
  const swRegistered = useRef(false);
  useEffect(() => {
    if (!pwa || swRegistered.current) return;
    swRegistered.current = true;
    try {
      registerServiceWorker(() => {
        if (!updateLater.current) setUpdateReady(true);
      });
    } catch {
      // 登録できなくても、画面はふだんどおり動く。
    }
  }, [pwa]);
  // ［あとで］で知らせを閉じたら、押したボタンは消える。フォーカスを BODY に落とさず、今の画面の始まりへ移す
  // （ほかの所にフォーカスがあれば動かさない）。
  const laterFocus = useRef(false);
  useEffect(() => {
    if (updateReady || !laterFocus.current) return;
    laterFocus.current = false;
    focusFirst(AFTER_UPDATE_LATER_TARGETS);
  }, [updateReady]);

  // ホーム画面に置く版：ブラウザの「アプリとして入れる」（Android の Chrome など）が使えるようになったら、はじめの画面に
  // ［ホーム画面に追加する］を出す。install は1回だけ使える（断られたら、メニューからの追加を案内する）。
  const [installer, setInstaller] = useState<{ install: () => Promise<boolean> } | null>(null);
  const [installState, setInstallState] = useState<'idle' | 'busy' | 'accepted' | 'dismissed'>('idle');
  useEffect(() => {
    if (!pwa) return;
    try {
      const stop = listenInstallPrompt((install) => {
        setInstaller({ install });
        setInstallState('idle');
      });
      return typeof stop === 'function' ? stop : undefined;
    } catch {
      return undefined;
    }
  }, [pwa]);
  const installApp = () => {
    const current = installer;
    if (!current || installState === 'busy') return;
    setInstallState('busy');
    let asked: Promise<boolean>;
    try {
      asked = Promise.resolve(current.install());
    } catch {
      asked = Promise.resolve(false);
    }
    void asked
      .then(
        (ok) => ok === true,
        () => false,
      )
      .then((ok) => {
        setInstaller(null);
        setInstallState(ok ? 'accepted' : 'dismissed');
      });
  };

  useEffect(() => {
    // 本番の版：はじめの画面のあいだは、画面の覚え書きも書かない（まだ何も選んでいない。前の版のデモの残りの
    // 覚え書き（［翌日へ進む］）を、本物の日付に書き換えると、次に開いたときにデモの家族が本物の日付で開いてしまう）。
    if (live && welcome) return;
    writeUiPrefs(uiPrefsNow());
  }, [state.chat, senders, senderPref, aiMode, aboutSeen, clock, noticePrefs, welcome]);

  /**
   * 本人の画面に出す人：選んだ人。いなければ、体を入れてある人、だれでも（いっしょに食べない1歳未満は除く）の順。
   * きょうの輪の画面は、体を入れてある人だけ。はじめての人の設定から［戻る］で戻ったら、その前に見ていた人を出す。
   */
  const eaters = state.household.members.filter(eatsWithUs);
  const chosen = eaters.find((m) => m.id === personId);
  const seenPerson = useRef<string | null>(null);
  const onRing = (route === 'cook' ? under : route) === 'person';
  const person =
    (onRing && chosen && !isPersonal(chosen) ? eaters.find((m) => m.id === seenPerson.current && isPersonal(m)) : chosen) ?? eaters.find(isPersonal) ?? chosen ?? eaters[0];
  if (onRing && person && isPersonal(person)) seenPerson.current = person.id;

  /** 「今週のおすすめ」：選んだ希望と、作った3つの案（決めるまで、ほかの画面へ移っても残る）。 */
  const osusume = useOsusume({
    state,
    stateRef,
    epochRef,
    catalog,
    ai,
    aiMode,
    aiReady: ai.canSuggest,
    watching: route === 'osusume-cards' || route === 'osusume-week',
  });
  /** 「いまある物で作る」：選んだ食材・日・料理（決めるまで、ほかの画面へ移っても残る）。 */
  const fridge = useFridge({ state, epochRef });
  /** カードと1週間の画面に、出すもの（作った案か、作っているところ）があるか。 */
  const hasPlans = osusume.desk !== null || osusume.busy !== null;
  const hasPlansRef = useRef(hasPlans);
  hasPlansRef.current = hasPlans;
  // 出す案がない（画面の名前で開いた・家族を変えて、案が合わなくなった）ときは、希望の画面にする（履歴は足さない）。
  const osusumeBack: Route | null =
    route === 'osusume-cards' && !hasPlans
      ? 'osusume'
      : route === 'osusume-week' && !osusume.draft && osusume.busy?.kind !== 'plans'
        ? hasPlans
          ? 'osusume-cards'
          : 'osusume'
        : null;
  // 本人の画面も同じ：体をまだ入れていない人なら、その設定にする（家族を外したあとなどで、出す人がいなければ、トークにする）。
  const personBack: Route | null = (route === 'person' || route === 'person-set') && !person ? 'talk' : route === 'person' && person && !isPersonal(person) ? 'person-set' : null;
  const backTo = osusumeBack ?? personBack;
  useEffect(() => {
    if (!backTo) return;
    const at = trail.current.indexOf(backTo);
    if (at >= 0) trail.current = trail.current.slice(0, at);
    setRoute(backTo);
    try {
      window.history.replaceState(window.history.state, '', `#${backTo}`);
    } catch {
      // ハッシュを変えられなくても、画面は切り替える。
    }
  }, [backTo]);
  // 電波のない所でアプリを開いたあとでも、おすすめを開いたときに AI が使えるようになっていれば使う。
  useEffect(() => {
    if (route === 'osusume' && aiMode !== 'off') ai.recheck();
  }, [route === 'osusume', aiMode, ai]);

  useEffect(() => {
    const onHash = () => {
      const r = readRoute();
      // 端末・ブラウザの「戻る」で、もう案のないカードの画面に来たとき（1週間を決めたあとなど）は、もう1つ前まで戻る。
      if (r !== routeRef.current && (r === 'osusume-cards' || r === 'osusume-week') && !hasPlansRef.current) {
        window.history.back();
        return;
      }
      // 端末・ブラウザの「戻る」で前の画面に戻ったとき：［戻る］で戻る先も、その画面を開いたときのものにする。
      if (r !== routeRef.current) {
        const at = trail.current.lastIndexOf(r);
        trail.current = at >= 0 ? trail.current.slice(0, at) : isOver(r) ? trail.current : [];
      }
      setRoute(r);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toastMs(toast.text));
    return () => clearTimeout(t);
  }, [toast]);

  // 料理モードの続きを覚えておく。タイマーは、どの画面を開いていても、時間が来たら音で知らせる。
  useEffect(() => {
    if (!welcome) writeCook(cook);
  }, [cook, welcome]);
  // スマホの通知（スマホアプリだけ）：今日の夕食・買い物の日・料理のタイマー。押したら、その画面を開く。
  const notices = useNotices({
    state,
    catalog,
    prefs: noticePrefs,
    onPrefs: setNoticePrefs,
    timers: cook?.timers ?? NO_TIMERS,
    active: !welcome,
    onOpen: (t) => openNotice(t),
  });
  useAlarm(cook?.timers ?? NO_TIMERS, notices.timer === 'on');

  const commit = useCallback((next: AppState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const showToast = useCallback((text: string) => {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, text });
  }, []);

  const setClock = useCallback((next: ClockMode) => {
    clockRef.current = next;
    setClockState(next);
  }, []);

  /** AI の読み取り中で、追いつくのを見送ったか（読み取りが終わったら、すぐにもう一度試す）。 */
  const catchUpLater = useRef(false);

  /**
   * 試用モード（本物の日付で進める）で、記録の日付が日本時間の今日より前なら、今日まで1日ずつ進める（まとめて1回だけ保存する）。
   * AI の読み取り中は進めない（「明日」などを、送ったときの日付で読んでいるため）。読み取りが終わったら、もう一度試す。
   * 記録の日付が今日より先なら、何もしない（日付は戻さない）。lead は、知らせの前に付ける文（切り替え・読み込みのとき）。
   */
  const catchUp = (lead = ''): void => {
    if (clockRef.current !== 'calendar') return;
    if (busyRef.current) {
      catchUpLater.current = true;
      if (lead) showToast(lead);
      return;
    }
    const r = catchUpTo(stateRef.current, catalog, todayFn());
    if (!r) {
      if (lead) showToast(lead);
      return;
    }
    commit(r.state);
    showToast(`${lead}${catchUpText({ days: r.days, pushed: r.pushed, today: r.state.today })}`);
  };
  const catchUpRef = useRef(catchUp);
  catchUpRef.current = catchUp;

  /**
   * 同じページを開いたほかのタブ（LINE のリンクから開き直した、など）が、あとから記録を保存していたら、それを読み直す。
   * 読み直さないと、古いタブが日付を進めるとき（画面に戻った・1分ごと）に古い記録で上書きして、ほかのタブで答えた記録が消える。
   * 日付の進め方と、送った人の覚え書きも、ほかのタブが保存したものにそろえる。読み取り中の AI の結果は使わない（epoch）。
   * 読み直したら true。
   */
  const adoptStored = (): boolean => {
    const raw = readStoredRaw();
    if (raw === null || raw === savedRaw.current) return false;
    const next = parseStoredState(raw);
    if (!next) return false;
    const prefs = readUiPrefs();
    // 本番の版は、ほかの窓（前の版のまま開いていた窓）が［翌日へ進む］のデモとして保存した記録を読み直さない。
    if (live && prefs.clock === 'demo') return false;
    savedRaw.current = raw;
    epochRef.current += 1;
    if (prefs.clock && !live) setClock(prefs.clock);
    if (prefs.senders) setSenders((cur) => ({ ...cur, ...prefs.senders }));
    // 「AIで読み取り」の印は、同じ id で同じ文のメッセージにだけ残す（ほかのタブで始め直すと、id がまた1から振られる）。
    const before = new Map(stateRef.current.chat.map((m) => [m.id, m.text]));
    const same = new Set(next.chat.filter((m) => before.get(m.id) === m.text).map((m) => m.id));
    setMarks((cur) => Object.fromEntries(Object.entries(cur).filter(([id]) => same.has(id))));
    commit(next);
    // はじめの画面を出しているあいだに、ほかのタブ（同じ端末のブラウザ）で家族を設定した：その家族で開く。
    setWelcome(false);
    return true;
  };
  const adoptRef = useRef(adoptStored);
  adoptRef.current = adoptStored;

  // 開いたとき・画面に戻ったとき（別のアプリやタブから）・ウィンドウに戻ったとき・1分ごとに、本物の日付に追いつく
  // （ほかのタブが保存した記録があれば、先に読み直す）。
  useEffect(() => {
    const run = () => {
      adoptRef.current();
      catchUpRef.current();
      setHour(fiveMinutes(hourRef.current()));
    };
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') run();
      // 設定の途中で、ほかのアプリへ移った（そのまま、アプリが閉じられることがある）：足したアレルギーを、いま保存する。
      else flushSync(() => keepAllergyRef.current(true));
    };
    // ほかのタブが保存した（このタブが開いたままでも届く）。localStorage.clear() のときは key が null。
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === STORAGE_KEY) run();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', run);
    window.addEventListener('storage', onStorage);
    const timer = window.setInterval(run, CATCH_UP_INTERVAL_MS);
    run();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', run);
      window.removeEventListener('storage', onStorage);
      window.clearInterval(timer);
    };
  }, []);

  /** 画面を移る。keepTrail：［戻る］で戻る先を、そのまま残す（openOver と goBack だけが使う）。 */
  const navigate = useCallback(
    (r: Route, keepTrail = false) => {
      if (!keepTrail) trail.current = [];
      if (routeRef.current === 'passport' && r !== 'passport') setJustNow([]);
      // シートを開くときは、押したボタンを覚えておき、閉じたらそこへフォーカスを戻す。シートから、下のメニューでほかの
      // シートへ移ったときは、そのメニューのボタンに戻す（はじめに押したボタンではなく、今の画面のボタンへ）。
      const from = focusedElement();
      if (isSheet(r) && (!isSheet(routeRef.current) || from?.closest('.menu'))) sheetReturn.current = from;
      // 本番の版：初回設定（#start）から出るとき（始めた・やめた）は、履歴を足さずに置き換える。Android の「戻る」で、
      // 終えた初回設定の空の画面に戻らないように。
      // 本人の設定を終えたときも同じ（「戻る」で、終えた設定に戻らないように）。
      const leaveStart = (live && routeRef.current === 'start' && r !== 'start') || (routeRef.current === 'person-set' && r === 'person');
      setRoute(r);
      setAboutOpen(false);
      try {
        if (window.location.hash !== `#${r}`) {
          if (leaveStart) window.history.replaceState(window.history.state, '', `#${r}`);
          else window.location.hash = r;
        }
      } catch {
        // ハッシュを変えられなくても、画面は切り替える。
      }
    },
    [live],
  );

  /** ほかの画面の上に開く（［戻る］で、今の画面に戻る。もう開いている途中の画面なら、そこまで戻る）。 */
  const openOver = (r: OverRoute) => {
    const cur = routeRef.current;
    const at = trail.current.indexOf(r);
    if (at >= 0) trail.current = trail.current.slice(0, at);
    else if (cur !== r) trail.current = [...trail.current, cur];
    if (r === 'cook' && cur !== 'cook') {
      setUnder(cur);
      cookReturn.current = focusedElement();
    }
    navigate(r, true);
  };
  /** ［戻る］。戻る先がなければ（この画面の名前で開いたとき）、料理モードと本人の画面はトークへ、ほかは今週の献立へ。 */
  const goBack = () => {
    const parent = PARENT[routeRef.current];
    const to = parent ?? trail.current[trail.current.length - 1] ?? (routeRef.current === 'cook' || isPerson(routeRef.current) ? 'talk' : 'week');
    const at = parent ? trail.current.lastIndexOf(parent) : trail.current.length - 1;
    if (at >= 0) trail.current = trail.current.slice(0, at);
    navigate(to, true);
  };

  const openAbout = () => {
    // 広い画面では案内が左に出ているので、重ねて開かない（「?」も出ていない）。
    if (wide) return;
    aboutReturn.current = focusedElement();
    setAboutOpen(true);
    setAboutSeen(true);
  };

  /** 家族の丸を押したとき：その人の画面を開く（まだ体を入れていなければ、設定から始める）。 */
  const openPerson = (id: string) => {
    const m = stateRef.current.household.members.find((x) => x.id === id);
    if (!m || !eatsWithUs(m)) return;
    setPersonId(id);
    if (isPersonal(m)) {
      if (routeRef.current !== 'person') openOver('person');
      return;
    }
    setSetTab(m.ageBand === 'adult' ? 'goal' : 'body');
    openOver('person-set');
  };
  /** 設定で［決める］を押したとき：その人の画面へ（はじめて入れた人は、設定の代わりに開く）。 */
  const savePerson = (next: Member, note: string, ended: boolean) => {
    allergyDraft.current = null;
    setPersonId(next.id);
    changeMember(next, 'settings', note, ended);
    if (trail.current[trail.current.length - 1] === 'person') trail.current = trail.current.slice(0, -1);
    navigate('person', true);
  };
  /** 本人の画面で記録したとき（食べた物・体重・ごはんの量）：何も言わない。体重がへって、選べなくなった目的・食べる時間を戻したときだけ知らせる。 */
  const recordBody = (member: Member, body: Body, ended = false) => {
    const fitted = fitBody(body, member.ageBand) ?? body;
    const note = backNote(body, fitted);
    changeMember({ ...member, body: fitted }, note ? 'settings' : 'quiet', note, ended || body.goal !== fitted.goal);
  };
  /** 設定の画面で、アレルギーを押したとき。 */
  const pickAllergy = (member: Member, value: Exclusion[]) => {
    const cur = allergyDraft.current;
    allergyDraft.current = cur?.id === member.id ? { ...cur, value } : { id: member.id, base: member.exclusions, value, early: [] };
  };
  /**
   * ［決める］を押さずに設定を離れたとき（［戻る］・端末の「戻る」・下のメニュー・ほかの人）：足したアレルギーは保存する。
   * 目的や体は、これまでどおり、［決める］を押すまで変えない。early：アプリを離れただけ（画面は開いたまま。何も言わない）。
   */
  const keepAllergy = (early = false) => {
    const draft = allergyDraft.current;
    const member = stateRef.current.household.members.find((m) => m.id === draft?.id);
    if (!early) allergyDraft.current = null;
    if (!draft || !member) return;
    const { exclusions, added, dropped } = keepExclusions(member.exclusions, draft);
    if (early) allergyDraft.current = { ...draft, early: added };
    const next = { ...member, exclusions };
    const rest = dropped.length > 0 ? `${dropped.map((e) => exclusionName(e, catalog)).join('・')}は、除いたままです。変えるときは、［決める］を押してください。` : '';
    if (added.length > 0 && !early) changeMember(next, 'allergy', rest);
    else {
      if (added.length > 0 || draft.early.length > 0) changeMember(next, 'quiet');
      if (rest && !early) showToast(rest);
    }
  };
  keepAllergyRef.current = keepAllergy;
  /** 料理モードを開いているか（アプリの上に重なる）。base は、その下（ふだんは今）の画面。 */
  const cooking = route === 'cook' && !welcome;
  const base: Route = route === 'cook' ? (under === 'start' ? 'talk' : under) : route;
  /** 画面を横に並べるか（Mac のアプリの広い窓）：トークは左に、ほかの画面は右に、どちらもいつも出しておく。 */
  const split = broad && mac && !welcome && route !== 'start';
  /** トークのほかに出す画面。並べているときは、何も開いていなければ今週の献立。 */
  const side: Route = split && base === 'talk' ? 'week' : base;
  /** トークの上に、ほかの画面が重なっているか（並べているときは、重ならない）。 */
  const sheetOpen = isSheet(base) && !split;

  // 設定の画面を離れたとき・ほかの人の設定に変わったとき。
  const setting = base === 'person-set' ? person?.id : undefined;
  useEffect(() => () => keepAllergyRef.current(), [setting]);

  // トークでは、知らせを上の帯（今日の夕食）のすぐ下に出す。下に出すと、いま押してほしい返事のボタンに重なるため。
  useLayoutEffect(() => {
    const region = toastRegion.current;
    const frame = region?.parentElement;
    if (!region || !frame) return;
    const log = sheetOpen || split ? null : frame.querySelector('.log');
    region.style.top = log ? `${log.getBoundingClientRect().top - frame.getBoundingClientRect().top + 10}px` : '';
  }, [toast, sheetOpen, split]);

  // シートや案内を閉じたら、開いたときのボタンにフォーカスを戻す（キーボードで続けて操作できるように）。
  const prevSheetOpen = useRef(sheetOpen);
  useEffect(() => {
    const was = prevSheetOpen.current;
    prevSheetOpen.current = sheetOpen;
    if (was && !sheetOpen && route === 'talk') restoreFocus(sheetReturn, ['.menu [aria-current="page"]']);
  }, [sheetOpen, route]);
  const prevCooking = useRef(cooking);
  useEffect(() => {
    const was = prevCooking.current;
    prevCooking.current = cooking;
    if (was && !cooking && route !== 'start') restoreFocus(cookReturn, ['.phone .sheet-title', '.menu [aria-current="page"]']);
  }, [cooking, route]);
  // 画面の名前（#cook）で開いたときは、続きか、今日の献立から始める。作る料理がなければ、トークへ。
  useEffect(() => {
    if (!cooking || cook) return;
    const target = defaultCookTarget(state, catalog);
    const next = target && openCook(null, state, catalog, target);
    if (next) setCook(next);
    else navigate('talk');
  }, [cooking, cook]);
  const prevAboutVisible = useRef(aboutVisible);
  useEffect(() => {
    const was = prevAboutVisible.current;
    prevAboutVisible.current = aboutVisible;
    if (!was || aboutVisible || route === 'start') return;
    // 幅が広がって閉じたときは、開いたボタン（「?」「試し方を見る」）は出ていないので、左に出た案内の見出しへ移す。
    if (wide) aboutReturn.current = null;
    restoreFocus(aboutReturn, wide ? [ABOUT_COL_HEADING] : ['.about-toggle']);
  }, [aboutVisible, route, wide]);

  // 幅が変わって、フォーカスのあった所が隠れた・消えたとき（BODY に落ちないように）、同じ案内のある見える所へ移す。
  // 広い画面：「?」「試し方を見る」と重ねた案内は出ない → 左の案内の見出しへ。
  // 狭い画面：左の案内は出ない → 同じ案内を開く「?」へ（初回設定の画面なら、その見出しへ）。
  const lastFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement) lastFocus.current = e.target;
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);
  const prevWide = useRef(wide);
  useEffect(() => {
    const was = prevWide.current;
    prevWide.current = wide;
    if (was === wide) return;
    const hidden = wide ? HIDDEN_WHEN_WIDE : HIDDEN_WHEN_NARROW;
    const now = document.activeElement;
    const nowHidden = now instanceof HTMLElement && now !== document.body && !!now.closest(hidden);
    // フォーカスがほかの見える所にあれば動かさない。BODY に落ちていたら、落ちる前の所が今の幅で隠れる所だったときだけ移す。
    if (!nowHidden && (hasUsableFocus() || !lastFocus.current?.closest(hidden))) return;
    const targets = wide ? [ABOUT_COL_HEADING] : NARROW_FOCUS_TARGETS;
    targets
      .map((s) => document.querySelector<HTMLElement>(s))
      .find((e) => focusable(e) && !e.closest(hidden))
      ?.focus();
  }, [wide]);

  /** 手前に開いている物を1つ閉じる（案内 → 重ねた画面 → シート）。閉じる物がなければ false。 */
  const closeTop = (): boolean => {
    if (aboutVisible) setAboutOpen(false);
    else if (isOver(route)) goBack();
    else if (isSheet(base)) navigate('talk');
    else return false;
    return true;
  };
  // スマホアプリの［戻る］：Esc と同じ順に閉じ、初回設定では、やめて戻る。閉じる物がなければ、アプリを下げてもらう。
  useDeviceBack(BACK_LEVEL.app, () => {
    if (route === 'start') {
      navigate('talk');
      return true;
    }
    return !welcome && closeTop();
  });

  // Esc でシートや案内を閉じる（日本語入力の変換中の Esc は除く）。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      closeTop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** 新しく増えた利用者の発言に、送った人を記録する（画面だけの情報）。 */
  const recordSenders = (prev: AppState, next: AppState, who = senderRef.current) => {
    const before = new Set(prev.chat.map((m) => m.id));
    const added = next.chat.filter((m) => m.from === 'user' && !before.has(m.id));
    if (added.length === 0) return;
    setSenders((s) => ({ ...s, ...Object.fromEntries(added.map((m) => [m.id, who])) }));
  };

  const runAction = (action: Action, opts: { toast?: boolean } = {}) => {
    const prev = stateRef.current;
    const r = applyAction(prev, catalog, action);
    recordSenders(prev, r.state);
    commit(r.state);
    if (!noteStamps(prev, r.state) && opts.toast && r.replies[0]) showToast(firstLine(r.replies[0].text));
  };

  /** 国の料理をはじめて作ったら、料理パスポートのスタンプを知らせる。新しいスタンプがあれば true。 */
  const noteStamps = (before: AppState, after: AppState): boolean => {
    const fresh = newStamps(before, after, catalog);
    if (fresh.length === 0) return false;
    setJustNow((cur) => [...cur.filter((c) => !fresh.includes(c)), ...fresh]);
    showToast(stampToast(fresh, after, catalog));
    return true;
  };

  const sendText = async (body: string) => {
    const trimmed = body.trim();
    if (!trimmed || busyRef.current) return;
    const text = `@きめとく ${trimmed}`;
    const cur = stateRef.current;
    const epoch = epochRef.current;
    // 送る人は、送ったときの人（AI の読み取り中に「送る人」を替えても、この書き込みは送ったときの人のもの）。
    const sender = senderRef.current;
    let reading: AiReading = { commands: null, source: 'rules' };
    if (ai.available && aiMode !== 'off') {
      // おまかせ：ルールで読めないときだけ AI（利用者の Claude の利用枠を使うので、呼ぶ回数を抑える）。
      // 命令だけでなく、前日の確認への答え（「作った」「昨日は無理だった」）と短いあいさつも、ルールで読めたとみなす。
      if (aiMode === 'always' || !readableByRules(cur, catalog, text, sender)) {
        busyRef.current = true;
        setPendingText(trimmed);
        try {
          reading = await ai.read(trimmed, cur, catalog);
        } finally {
          busyRef.current = false;
          setPendingText(null);
          // 読み取り中に日付が変わっていたら（試用モード）、この書き込みの返事を入れてから追いつく。
          if (catchUpLater.current) {
            catchUpLater.current = false;
            window.setTimeout(() => catchUpRef.current(), 0);
          }
        }
        if (epochRef.current !== epoch) {
          // 読み取りのあいだに家族や記録が入れ替わった。前の状態で読んだ結果（member の id や日付）は、新しい状態に入れない。
          showToast('家族やデータが入れ替わったので、さっきの書き込みは使いませんでした。');
          return;
        }
        if (reading.notice) showToast(reading.notice);
      }
    }
    const prev = stateRef.current;
    // AI の結果は、画面だけが知っていることで整える（「俺」「わたし」は送る人の欠席に、落とした日付はルールの日付に）。
    const commands = reading.commands ? prepareAiCommands(prev, catalog, text, reading.commands, sender) : undefined;
    // 送る人を渡す：人を書かない「明日飲み会」「今日はいらない」は、送った人の欠席にする（エンジンの UserTextOptions）。
    const r = handleUserText(prev, catalog, text, commands, { senderId: sender || undefined });
    recordSenders(prev, r.state, sender);
    const last = r.replies[r.replies.length - 1];
    if (last) setMarks((m) => ({ ...m, [last.id]: reading.source }));
    commit(r.state);
    noteStamps(prev, r.state);
  };

  const advance = () => {
    // 読み取り中は進めない（「明日」などを、送ったときの日付で読んでいるため）。ボタンも押せなくしてある。
    if (busyRef.current) return;
    const r = advanceDay(stateRef.current, catalog);
    commit(r.state);
    const pushed = r.replies.filter((m) => m.push).length;
    showToast(`${formatJa(r.state.today)}になりました。${pushedText(pushed)}`);
  };

  /**
   * 日付の進め方を切り替える（家族と設定）。本物の日付に切り替えるときに、記録の日付が今日より先なら切り替えず、
   * わけを返す（その場で出す）。今日より前なら、すぐに追いつく。
   */
  const changeClock = (next: ClockMode): string | null => {
    if (next === clockRef.current) return null;
    if (next === 'demo') {
      setClock('demo');
      showToast('［翌日へ進む］で日付を進めます。');
      return null;
    }
    const cur = stateRef.current;
    if (cur.today > todayFn()) return clockAheadText(cur.today);
    setClock('calendar');
    catchUp('本物の日付で進めます。');
    return null;
  };

  const changeHousehold = (next: Household, change: HouseholdChange) => {
    const prev = stateRef.current;
    let s: AppState = { ...prev, household: next };
    const removed = change.removedMemberIds ?? [];
    // 家族を外したら、読み取り中の結果は使わない（外した人の id が、あとで加えた人に使われることがあるため）。
    if (prev.household.members.some((m) => !next.members.some((n) => n.id === m.id))) epochRef.current += 1;
    // 送る人を外したら、送る人の覚え書きも消す（最初の大人に戻す）。残すと、あとで加えた人が同じ id になったとき
    // （いちばん大きい番号の人を外すと、次に加えた人が同じ番号になる）、黙ってその人が送る人になり、その人の欠席が記録される。
    const goneMembers = prev.household.members.filter((m) => !next.members.some((n) => n.id === m.id));
    const gone = goneMembers.map((m) => m.id);
    if (gone.length > 0) {
      setSenderPref((p) => (p && gone.includes(p) ? undefined : p));
      // 外した人の発言は、外したときの名前で出し続ける（最初の大人や、同じ id で加えた人の名前にしない）。
      const names = new Map(goneMembers.map((m) => [m.id, m.nickname]));
      setSenders((cur) => Object.fromEntries(Object.entries(cur).map(([msg, who]) => [msg, names.has(who) ? formerSender(names.get(who) ?? '') : who])));
    }
    if (removed.length > 0) {
      s = {
        ...s,
        meals: s.meals.map((m) =>
          m.absentMemberIds.some((id) => removed.includes(id))
            ? { ...m, absentMemberIds: m.absentMemberIds.filter((id) => !removed.includes(id)) }
            : m,
        ),
      };
    }
    // 家族を加えたとき、加える前に過ぎた「みんな外で食べた日」は、加えた人も家で食べなかった日にしておく。振り返りと試用の記録は
    // 過ぎた日も今の家族で数えるので、そのままでは、その日が「記録なし」の献立の日に変わってしまう（作りましたか？も聞いていない）。
    const added = next.members.filter((m) => !prev.household.members.some((p) => p.id === m.id)).map((m) => m.id);
    if (added.length > 0) {
      s = {
        ...s,
        meals: s.meals.map((m) =>
          m.date < s.today && m.dishIds.length > 0 && nobodyEats(prev, m)
            ? { ...m, absentMemberIds: [...m.absentMemberIds, ...added.filter((id) => !m.absentMemberIds.includes(id))] }
            : m,
        ),
      };
    }
    let regenerated = false;
    if (change.regenerate) {
      // 献立の曜日から外れた、これからの献立は消す（作り直しでは上書きされないため）。もともと献立の曜日でない日に自分で足した夕食は残す。
      const dinner = new Set<number>(next.settings.dinnerWeekdays);
      s = {
        ...s,
        meals: s.meals.filter(
          (m) =>
            m.date < s.today ||
            dinner.has(weekdayOf(m.date)) ||
            m.status === 'cooked' ||
            m.status === 'skipped' ||
            isExtraDinner(prev.household.settings, m),
        ),
      };
      // 家族の変更（keepSafe）は、今の家族で出せなくなった日だけを作り直す。設定の変更は週を作り直す。
      const r = replan(s, catalog, prev.chat, !!change.keepSafe);
      s = r.state;
      regenerated = r.regenerated;
    }
    // 食事（お弁当・朝ごはん・お昼）の変更：夕食の献立は作り直さず、買い物リストだけを作り直す（チェックは引き継ぐ）。
    const reshopped = !change.regenerate && !!change.reshop;
    if (reshopped) s = { ...s, shopping: buildShoppingLists(s, catalog) };
    commit(s);
    if (change.toastAfter && !change.keepSafe) {
      showToast(`${change.toastAfter(s)}${keptText(prev, s)}`);
    } else if (!regenerated) {
      showToast(reshopped ? `${change.toast}買い物リストも直しました。` : change.toast);
    } else if (change.keepSafe) {
      // トークの返事（エンジンの regenerate_week の keepSafe）と同じ言い方にする。
      const { redone, raku } = redoneDays(prev, s);
      showToast(`${change.toast}${familyRedoText(redone, raku, droppedMealsText(s, catalog, droppedMeals(prev, s)))}`);
    } else {
      showToast(`${change.toast}献立も作り直しました。${keptText(prev, s)}`);
    }
  };

  /**
   * 1人分の、目的・体・アレルギー・食べた物を変える。目的を選び直したら献立を作り直し、アレルギーや年齢の区分が変わったら出せない日だけを
   * 替え、食べる量が変わったら人数と買い物だけを直す。体重がへったなどで目的が終わった（ended）ときは、献立は替えない（もう買って
   * あることがある）。今夜の献立を食べない（食べる）と記録したら、その人の分を、作る量から外す（戻す）。
   * how が 'quiet'（食べた物・体重の記録など）なら、作る量が変わったときのほかは、知らせを出さない。'allergy' は、設定の途中で離れたとき。
   * note は、知らせに足すひとこと（'allergy' は終わりに、ほかは、はじめに）。
   */
  const changeMember = (given: Member, how: 'settings' | 'quiet' | 'allergy', note = '', ended = false) => {
    const prev = stateRef.current;
    const old = prev.household.members.find((m) => m.id === given.id);
    if (!old) return;
    const next: Member = given.body ? { ...given, body: noteBody(old.body, given.body, prev.today) } : given;
    const goal = !ended && (old.body?.goal ?? 'keep') !== (next.body?.goal ?? 'keep');
    const safety = JSON.stringify(old.exclusions) !== JSON.stringify(next.exclusions);
    let s: AppState = { ...prev, household: { ...prev.household, members: prev.household.members.map((m) => (m.id === next.id ? next : m)) } };
    let replanned = false;
    if (goal || safety || old.ageBand !== next.ageBand || portionOf(old) !== portionOf(next)) {
      const r = replan(s, catalog, prev.chat, !goal);
      s = r.state;
      replanned = r.regenerated;
    } else if (extraAmounts(prev) !== extraAmounts(s)) {
      s = { ...s, shopping: buildShoppingLists(s, catalog) };
    }
    const { redone, raku } = redoneDays(prev, s);
    const changed = replanned && (redone.length > 0 || raku.length > 0 || droppedMeals(prev, s).length > 0);
    // 料理が変わらなければ、トークには何も足さない（人数と買い物だけを、だまって直す）。
    if (!changed) s = { ...s, chat: prev.chat };
    const tonight = (m: Member) => JSON.stringify(m.body?.log?.[prev.today]?.dinner);
    const dinner = tonight(old) === tonight(next) ? null : followDinner(s, catalog, next.id, hourRef.current());
    if (dinner?.change) {
      const swapped = redoneDays(s, dinner.state).redone.length > 0;
      commit(dinner.state);
      showToast(dinner.change === 'out' ? `今夜の夕食から、${next.nickname}の分を減らしました。` : `今夜の夕食に、${next.nickname}の分を戻しました。${swapped ? '料理も替えました。' : ''}`);
      return;
    }
    commit(s);
    if (how === 'quiet') return;
    const fitted = `${note}${next.nickname}に合わせ`;
    const lead = how === 'allergy' ? 'アレルギーを保存しました。' : `${fitted}ました。`;
    const tail = how === 'allergy' ? note : '';
    if (!changed) showToast(`${lead}${tail}`);
    else if (goal) showToast(`${fitted}て、献立も作り直しました。${keptText(prev, s)}`);
    else showToast(`${lead}${familyRedoText(redone, raku, droppedMealsText(s, catalog, droppedMeals(prev, s)))}${tail}`);
  };

  /** mode：日付の進め方。本物の日付（calendar）で始めるときは、today を日本時間の今日にする。 */
  const startWith = (input: OnboardingInput, today: ISODate, message: string, mode: ClockMode) => {
    const s = createInitialState(input, catalog, today);
    epochRef.current += 1;
    allergyDraft.current = null;
    setSenders({});
    setMarks({});
    setSenderPref(adultsOf(s.household.members)[0]?.id);
    setClock(mode);
    // 前の家族の料理モードの続きとタイマーは使わない。
    setCook(null);
    setJustNow([]);
    // はじめの画面から始めたら、ここから保存する（次に開いたときは、ふだんどおりトークから）。
    setWelcome(false);
    commit(s);
    navigate('talk');
    showToast(message);
  };

  /** デモの家族は、いつも［翌日へ進む］で進める（今週の月曜から始まるので、本物の日付とは合わない）。 */
  const startDemo = (message = 'デモの家族で始めました。') =>
    startWith(DEMO_ONBOARDING, weekStartOf(todayFn()), message, 'demo');

  /** 書き出したデータを読み込んだあと、日付の進め方が記録の日付と合うようにする。done は、できたという知らせ。 */
  const afterImport = (s: AppState, done: string) => {
    if (clockRef.current !== 'calendar') {
      showToast(done);
      return;
    }
    if (s.today > todayFn()) {
      // 本物の日付より先の記録は、本物の日付では進められない（戻さない）ので、［翌日へ進む］のデモにする。
      setClock('demo');
      showToast(`${done}記録の日付（${formatJa(s.today)}）が今日より先なので、［翌日へ進む］で進めるデモにしました。`);
      return;
    }
    catchUp(done);
  };

  /**
   * 書き出したデータの家族と記録に、入れ替える（家族と設定の［読み込む］・はじめの画面の［移す］）。入れ替えられなければ、
   * わけを返す（その場で出す）。
   */
  const importState = (s: AppState, done: string): string | null => {
    // 本番の版は本物の日付だけで進めるので、今日より先の日付の記録は読み込まない（日付は戻さない）。
    if (live && s.today > todayFn()) return importAheadText(s.today);
    epochRef.current += 1;
    allergyDraft.current = null;
    setSenders({});
    setMarks({});
    setCook(null);
    setJustNow([]);
    // 家族ごと入れ替わるので、送る人も読み込んだ家族の最初の大人にする（はじめからの設定と同じ）。
    setSenderPref(adultsOf(s.household.members)[0]?.id);
    setWelcome(false);
    commit(s);
    navigate('talk');
    afterImport(s, done);
    return null;
  };

  const setPlan = (plan: 'free' | 'paid') => {
    const h = stateRef.current.household;
    if (h.settings.plan === plan) return;
    changeHousehold({ ...h, settings: { ...h.settings, plan } }, { regenerate: false, toast: planToast(plan, clockRef.current) });
  };

  /** 週の献立の画面を開く（ws：開く週。なければ今の週。day：はじめに見せる日。なければいちばん上から）。 */
  const openWeek = (ws: ISODate | null, day: ISODate | null = null) => {
    setWeekParam(ws);
    setWeekDay(day);
    setWeekJump((n) => n + 1);
    navigate('week');
  };
  const openShopping = (date: ISODate | null) => {
    setShoppingParam(date);
    navigate('shopping');
  };

  /** 料理モードを開く（その日の献立か、献立に入れる前の1品）。同じ日の続きがあれば、続きから。 */
  const startCook = (target: CookTarget) => {
    const next = openCook(cook, stateRef.current, catalog, target);
    if (!next) return;
    setCook(next);
    openOver('cook');
  };
  /** 料理モードの［作った］：記録して閉じる。はじめての国の料理なら、料理パスポートを開いてスタンプを見せる。 */
  const finishCook = (date: ISODate) => {
    const prev = stateRef.current;
    runAction({ type: 'cooked', date }, { toast: true });
    setCook((c) => c && { ...c, pages: {}, timers: c.timers.filter((t) => t.date !== date) });
    if (newStamps(prev, stateRef.current, catalog).length > 0) navigate('passport', true);
    else goBack();
  };
  /** 世界の料理で選んだとおりに、これからの献立を組み直して、はじめの国の料理の日を見せる。world がなければ、やめる。 */
  const applyWorld = (world: WorldSettings | null) => {
    const h = stateRef.current.household;
    const { world: _before, ...rest } = h.settings;
    changeHousehold(
      { ...h, settings: world ? { ...rest, world } : rest },
      { regenerate: true, toast: '世界の料理をやめました。', ...(world ? { toastAfter: worldToast } : {}) },
    );
    const first = world ? countryDays(stateRef.current)[0] : undefined;
    openWeek(first ? weekStartOf(first.date) : null, first?.date ?? null);
  };
  /** 「今週のおすすめ」の案に決める：献立・買い物リスト・家族の設定（曜日・予算・時間）に入れて、はじめの日を見せる。 */
  const decideWeek = () => {
    const prev = stateRef.current;
    const r = osusume.decide();
    if (!r?.ok) return;
    recordSenders(prev, r.state);
    commit(r.state);
    openWeek(r.wish.weekStart, r.plan.meals[0]?.date ?? null);
    showToast(`「${r.plan.title}」に決めました。買い物リストも、できています。`);
  };
  /** 「いまある物で作る」の料理に決める：選んだ物を在庫に入れ、その日の献立と買い物リストを直して、その日を見せる。 */
  const decideFromFridge = (choice: FridgeChoice, dish: FridgeDish) => {
    const prev = stateRef.current;
    const r = decideFridge(prev, catalog, choice);
    recordSenders(prev, r.state);
    commit(r.state);
    if (!r.ok) {
      fridge.pickDish(null);
      showToast(REFUSED_TEXT);
      return;
    }
    fridge.clear();
    openWeek(weekStartOf(choice.date), choice.date);
    showToast(decidedText(prev.today, choice.date, dish));
  };
  /** 料理パスポートですすめた料理を、献立に入れて、その日を見せる。 */
  const planFromPassport = (dishId: string, date: ISODate) => {
    runAction({ type: 'plan_dish', dishId }, { toast: true });
    openWeek(weekStartOf(date), date);
  };
  const openTimer = (t: CookTimer) => {
    if (!cook) return;
    setCook(goToTimer(cook, t));
    openOver('cook');
  };
  /** スマホの通知を押した：その日の献立・買い物リスト・タイマーを動かしている手順を開く。 */
  const openNotice = (target: NoticeTarget) => {
    // はじめの画面と、初回設定の途中（入れた物が消える）では、画面を移らない。
    if (welcome || routeRef.current === 'start') return;
    catchUp();
    if (target.open === 'timer') {
      const timer = cook?.timers.find((t) => sameTimer(t, target));
      if (timer) openTimer(timer);
    } else if (target.open === 'shopping') {
      openShopping(target.date);
    } else {
      openWeek(weekStartOf(target.date), target.date);
    }
  };

  const cardHandlers = {
    onOpenWeek: (ws: ISODate) => openWeek(ws),
    onOpenShopping: (date: ISODate) => openShopping(date),
    onOpenRecipe: (date: ISODate) => startCook({ date, dishId: null }),
  };

  /** 通知を受け取るかを聞く札を出すか（家族を設定したあと、トークで、決めるまで）。 */
  const askNotices = notices.available && notices.permission !== null && !notices.prefs && !welcome && (base === 'talk' || split);
  /** 札を閉じると、押したボタンは消える。フォーカスを BODY に落とさず、今の画面の始まりへ移す。 */
  const noticeFocus = useRef(false);
  useEffect(() => {
    if (askNotices || !noticeFocus.current) return;
    noticeFocus.current = false;
    focusFirst(AFTER_UPDATE_LATER_TARGETS);
  }, [askNotices]);

  const busy = pendingText !== null;
  /** 料理モードの外で、動いているタイマーを、下のメニューの上に出すか。 */
  const timersBar = !cooking && !!cook && cook.timers.length > 0;

  /**
   * リセット（家族と設定）。保存した内容と画面の設定を消す。ふだんはデモの家族で始め直す。本番の版では、
   * はじめの画面に戻る（家族を設定するまでは保存しない）。
   */
  const resetAll = () => {
    clearStored();
    // 画面の設定（AI の読み取り・案内の印）も既定に戻す。画面が壊れたときのリセットと同じ結果にする。
    setAiMode('auto');
    setAboutSeen(false);
    setNoticePrefs(undefined);
    if (!live) {
      startDemo('リセットしました。デモの家族で始めています。');
      return;
    }
    epochRef.current += 1;
    allergyDraft.current = null;
    setSenders({});
    setMarks({});
    setCook(null);
    setJustNow([]);
    setSenderPref(undefined);
    // 本番の版は、いつも本物の日付（はじめの画面のあいだも）。
    setClock('calendar');
    setWelcome(true);
    // 裏で持つ状態も、まだ何も保存していないときと同じにする（はじめの画面のあいだは保存しない）。
    commit(demoState(catalog, todayFn()));
    savedRaw.current = null;
    navigate('talk');
  };

  /** AI の読み取りの設定を変えたときの知らせ。AI が使えないときは、そう言う（ルールで読み取る）。 */
  const aiModeToast = (mode: AiMode): string => {
    if (mode === 'off') return 'AI を使わずに進めます。';
    if (aiStatus === 'blocked') return 'この画面では AI を使えないので、ルールで読み取ります。';
    if (aiStatus === 'none') return '今は AI につながっていないので、ルールで読み取ります。';
    return mode === 'always' ? 'いつも AI に読み取りを頼みます。' : 'ルールで読めないときだけ AI に頼みます。';
  };

  // はじめの画面の、ホーム画面への追加の案内（ホーム画面に置く版だけ。開いている所で出し分ける）。
  const guide = welcome && pwa
    ? installGuide({
        standalone: safeCheck(isStandalone),
        line: safeCheck(isLineInAppBrowser),
        ios: safeCheck(isIos),
        canPrompt: installer !== null,
        installed: installState === 'accepted',
      })
    : 'none';

  return (
    <div className={cls('shell', live && 'shell--pwa', mac && 'shell--mac')} data-split={split ? 'on' : undefined}>
      {mac ? null : (
        <aside className="about-col" aria-labelledby="about-title">
          <AboutPanel aiStatus={aiStatus} aiMode={aiMode} clock={clock} target={target} onStartOver={() => navigate('start')} />
        </aside>
      )}
      <main className="phone" aria-label={live ? 'きめとく' : 'きめとく（試作）'}>
        {pwa ? (
          <UpdateBanner
            // 初回設定のあいだは出さない（［更新する］で読み直すと、入力の途中の内容が消える）。閉じたら出す。
            shown={updateReady && route !== 'start'}
            inert={aboutVisible || cooking}
            onUpdate={() => applyUpdate()}
            onLater={() => {
              updateLater.current = true;
              laterFocus.current = true;
              setUpdateReady(false);
            }}
          />
        ) : null}
        {askNotices ? (
          <NoticeCard
            inert={aboutVisible || cooking}
            asking={notices.asking}
            onAccept={() => {
              noticeFocus.current = true;
              void notices.accept().then((ok) => {
                if (ok !== null) showToast(ok ? NOTICE_ACCEPTED_TOAST : NOTICE_DECLINED_TOAST);
              });
            }}
            onDecline={() => {
              noticeFocus.current = true;
              notices.decline();
              showToast(NOTICE_DECLINED_TOAST);
            }}
            onSettings={notices.openSettings}
          />
        ) : null}
        {route === 'start' ? (
          <Onboarding
            catalog={catalog}
            today={todayFn()}
            onStart={(input, mode) => {
              startWith(input, todayFn(), '設定しました。献立はトークに届いています。', mode);
              // ホーム画面に置く版：家族の記録を、ブラウザが勝手に消さないように頼む（1回。結果は使わない）。
              if (pwa) askToKeepData();
            }}
            // 本番の版は、デモの家族で始めるボタンも、日付の進め方の選択も出さない。
            onDemo={live ? undefined : () => startDemo()}
            onCancel={() => navigate('talk')}
            // はじめの画面から開いたときは、置き換える家族や記録がない（やめると、はじめの画面に戻る）。
            replaces={!welcome}
            focusTitle={welcome}
            target={target}
          />
        ) : welcome ? (
          <Welcome
            guide={guide}
            installing={installState === 'busy'}
            onInstall={installApp}
            onStart={() => navigate('start')}
            onMoveIn={target === 'native' ? (s) => importState(s, '家族と記録を移しました。') : undefined}
          />
        ) : (
          <>
            <DemoBar
              today={state.today}
              live={live}
              clock={clock}
              plan={state.household.settings.plan}
              busy={busy}
              showHint={!aboutSeen}
              inert={aboutVisible || cooking}
              onAdvance={advance}
              onPlanChange={setPlan}
              onHelp={openAbout}
            />
            <div className="app" data-screen={side} data-timers={timersBar ? 'on' : undefined} inert={cooking}>
              <div className="screens">
                <div className="talk-layer" inert={sheetOpen || aboutVisible}>
                  <Talk
                    state={state}
                    catalog={catalog}
                    marks={marks}
                    senders={senders}
                    senderId={senderId}
                    adults={adults}
                    onSenderChange={setSenderPref}
                    busy={busy}
                    pendingText={pendingText}
                    aiStatus={aiStatus}
                    onSend={(t) => void sendText(t)}
                    onAction={(a) => runAction(a)}
                    cardHandlers={cardHandlers}
                    onOpenDay={(date) => openWeek(weekStartOf(date), date)}
                    hour={hour}
                    onOpenPerson={openPerson}
                    onOpenPlate={() => openOver('plate')}
                    visible={!sheetOpen}
                    showTimes={clock !== 'calendar'}
                    examples={!live}
                    heading={!live}
                  />
                </div>
                {/* 案内を重ねて開いているあいだは、シートにもフォーカスが出ないようにする（display: contents の入れ物）。 */}
                <div className="sheet-layer" inert={aboutVisible}>
                  {side === 'week' ? (
                    <WeekSheet
                      state={state}
                      catalog={catalog}
                      weekStart={weekParam}
                      day={weekDay}
                      jump={weekJump}
                      onWeekChange={setWeekParam}
                      onAction={(a) => runAction(a, { toast: true })}
                      onCook={(date) => startCook({ date, dishId: null })}
                      onOpenOsusume={() => openOver('osusume')}
                      onOpenFridge={(date) => {
                        fridge.pickDate(date);
                        openOver('fridge');
                      }}
                      onOpenWorld={() => openOver('world')}
                      onOpenPassport={() => openOver('passport')}
                      onBack={() => navigate('talk')}
                    />
                  ) : null}
                  {isOsusume(base) ? (
                    <OsusumeSheet
                      step={OSUSUME_STEPS[base]}
                      state={state}
                      catalog={catalog}
                      tools={osusume}
                      onOpen={(step) => openOver(osusumeRoute(step))}
                      onDecide={decideWeek}
                      onBack={goBack}
                    />
                  ) : null}
                  {isFridge(base) ? (
                    <FridgeSheet
                      step={FRIDGE_STEPS[base]}
                      state={state}
                      catalog={catalog}
                      tools={fridge}
                      onOpen={(step) => openOver(step === 'foods' ? 'fridge' : 'fridge-dishes')}
                      onDecide={decideFromFridge}
                      onBack={goBack}
                    />
                  ) : null}
                  {base === 'world' ? (
                    <WorldSheet
                      state={state}
                      catalog={catalog}
                      onApply={applyWorld}
                      onStop={() => applyWorld(null)}
                      onOpenPassport={() => openOver('passport')}
                      onBack={goBack}
                    />
                  ) : null}
                  {base === 'passport' ? (
                    <PassportSheet
                      state={state}
                      catalog={catalog}
                      justNow={justNow}
                      onPlan={planFromPassport}
                      onOpenDay={(date) => openWeek(weekStartOf(date), date)}
                      onOpenRecipe={(dishId) => startCook({ date: null, dishId })}
                      onOpenWorld={() => openOver('world')}
                      onBack={goBack}
                    />
                  ) : null}
                  {base === 'person' && person && isPersonal(person) ? (
                    <PersonSheet
                      key={person.id}
                      state={state}
                      catalog={catalog}
                      member={person}
                      hour={hour}
                      onPick={openPerson}
                      onSet={(tab) => {
                        setPersonId(person.id);
                        setSetTab(tab ?? (person.body.age >= 18 ? 'goal' : 'body'));
                        openOver('person-set');
                      }}
                      onPlate={() => openOver('plate')}
                      onBody={(body, ended) => recordBody(person, body, ended)}
                      onBack={goBack}
                    />
                  ) : null}
                  {base === 'person-set' && person ? (
                    <PersonSetSheet
                      key={person.id}
                      state={state}
                      catalog={catalog}
                      member={person}
                      mark={marksOf(state.household.members).get(person.id)!}
                      live={live}
                      tab={setTab}
                      onTab={setSetTab}
                      onAllergy={(value) => pickAllergy(person, value)}
                      onDone={savePerson}
                      onToast={showToast}
                      onBack={goBack}
                    />
                  ) : null}
                  {base === 'plate' ? <PlateSheet state={state} catalog={catalog} onBack={goBack} /> : null}
                  {base === 'shopping' ? (
                    <ShoppingSheet
                      state={state}
                      catalog={catalog}
                      date={shoppingParam}
                      onDateChange={setShoppingParam}
                      onAction={(a) => runAction(a)}
                      onBack={() => navigate('talk')}
                      onToast={showToast}
                    />
                  ) : null}
                  {base === 'household' ? (
                    <HouseholdSheet
                      state={state}
                      catalog={catalog}
                      aiMode={aiMode}
                      aiStatus={aiStatus}
                      clock={clock}
                      target={target}
                      saveFailed={saveFailed}
                      notices={notices.available ? notices : undefined}
                      onNoticeDenied={() => showToast(forDevice(NOTICE_DENIED_TOAST))}
                      onClockChange={changeClock}
                      onAiModeChange={(mode) => {
                        setAiMode(mode);
                        showToast(aiModeToast(mode));
                      }}
                      onHouseholdChange={changeHousehold}
                      onImport={(s) => importState(s, '読み込みました。')}
                      onReset={resetAll}
                      onStartOver={() => navigate('start')}
                      onOpenWorld={() => openOver('world')}
                      hour={hour}
                      onOpenPerson={openPerson}
                      onBack={() => navigate('talk')}
                      onToast={showToast}
                    />
                  ) : null}
                </div>
              </div>
              {timersBar && cook ? (
                <CookTimers className="timers--bar" timers={cook.timers} onOpen={openTimer} onStop={(t) => setCook((c) => c && stopTimer(c, t))} />
              ) : null}
              <Nav
                current={isOver(side) || side === 'start' ? null : (side satisfies NavScreen)}
                beside={split}
                busy={busy}
                inert={aboutVisible}
                onTalk={() => navigate('talk')}
                onToday={() => {
                  // カードはトークに出るので、ほかの画面からはトークに移る。
                  if (sheetOpen) navigate('talk');
                  runAction({ type: 'open_today' });
                }}
                onWeek={() => openWeek(null)}
                onShopping={() => openShopping(null)}
                onHousehold={() => navigate('household')}
              />
              {aboutVisible ? (
                <div className="about-overlay" role="dialog" aria-modal="true" aria-labelledby="about-overlay-title">
                  <AboutPanel
                    aiStatus={aiStatus}
                    aiMode={aiMode}
                    clock={clock}
                    target={target}
                    onStartOver={() => navigate('start')}
                    onClose={() => setAboutOpen(false)}
                  />
                </div>
              ) : null}
              <div className="toast-region" role="status" aria-live="polite" ref={toastRegion}>
                {toast ? (
                  <div className="toast" key={toast.id}>
                    {toast.text}
                  </div>
                ) : null}
              </div>
            </div>
            {cooking && cook ? (
              <CookSheet
                state={state}
                catalog={catalog}
                cook={cook}
                onChange={setCook}
                onCooked={finishCook}
                onClose={goBack}
                timerNotice={notices.timer}
                onTimerStart={notices.timerStarted}
              />
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}

function DemoBar({
  today,
  live = false,
  clock,
  plan,
  busy,
  showHint,
  inert,
  onAdvance,
  onPlanChange,
  onHelp,
}: {
  today: ISODate;
  /**
   * 本番の版。見出し（うちの献立）・今日の日付・案内の「?」だけを出す（［翌日へ進む］・本物の日付の
   * 添え書き・「試し方を見る」・プランの切り替えは出さない。プランは家族と設定で変える）。
   */
  live?: boolean;
  /** 本物の日付で進める（試用）ときは、［翌日へ進む］の代わりに、そう書いた小さな添え書きを出す。 */
  clock: ClockMode;
  plan: 'free' | 'paid';
  /** AI の読み取り中。日付を進めない。 */
  busy: boolean;
  /** 案内をまだ開いていなければ、スマホ幅で「試し方を見る」を出す（広い画面では案内が左に出ているので出さない）。 */
  showHint: boolean;
  /** 案内を重ねて開いているあいだは、外へフォーカスが出ないようにする。 */
  inert: boolean;
  onAdvance: () => void;
  onPlanChange: (plan: 'free' | 'paid') => void;
  onHelp: () => void;
}) {
  const calendar = clock === 'calendar';
  if (live) {
    return (
      <div className="demo-bar demo-bar--pwa" role="region" aria-label="今日の日付" inert={inert} data-clock={clock}>
        <Hanko size={30} />
        <h1 className="talk-title">うちの献立</h1>
        <p className="demo-today">
          <span className="demo-label">今日</span>
          <strong className="demo-date num" data-testid="demo-today">
            {formatJa(today)}
          </strong>
        </p>
        <button type="button" className="icon-btn about-toggle" aria-label="きめとくについて" onClick={onHelp}>
          <Icon name="help" size={22} />
        </button>
      </div>
    );
  }
  return (
    <div className="demo-bar" role="region" aria-label={calendar ? '日付とプラン' : 'デモの操作'} inert={inert} data-clock={clock}>
      <p className={cls('demo-today', showHint && 'has-hint')}>
        <span className="demo-label">{calendar ? '今日' : '今日（デモ）'}</span>
        <strong className="demo-date num" data-testid="demo-today">
          {formatJa(today)}
        </strong>
        {showHint ? (
          <button type="button" className="demo-hint" onClick={onHelp}>
            試し方を見る
            <Icon name="next" size={14} />
          </button>
        ) : null}
      </p>
      {calendar ? (
        <p className="clock-note" data-testid="clock-note">
          本物の日付で
          <wbr />
          進めています
          <wbr />
          {joined('（試用）')}
        </p>
      ) : (
        <button type="button" className="btn btn--small btn--demo" disabled={busy} onClick={onAdvance}>
          翌日へ進む
          <Icon name="next" size={16} />
        </button>
      )}
      <div className="seg seg--small" role="group" aria-label="プラン（デモ）">
        <button type="button" className="seg-btn" aria-pressed={plan === 'free'} onClick={() => onPlanChange('free')}>
          無料
        </button>
        <button type="button" className="seg-btn" aria-pressed={plan === 'paid'} onClick={() => onPlanChange('paid')}>
          有料
        </button>
      </div>
      <button type="button" className="icon-btn about-toggle" aria-label="このプロトタイプについて" onClick={onHelp}>
        <Icon name="help" size={22} />
      </button>
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode; onReset: () => void; target: AppTarget }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('きめとく：画面の表示に失敗しました', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    // 本番の版は、保存を消すと、はじめの画面から始まる（デモの家族ではない）。
    const live = isLive(this.props.target);
    return (
      <div className={cls('shell', live && 'shell--pwa')}>
        <main className="phone">
          <div className="crash" role="alert">
            <h1 className="ob-title">表示できませんでした</h1>
            <p>
              {live
                ? '保存されていた状態を読み込めなかったようです。はじめの画面から始め直せます。'
                : '保存されていた状態を読み込めなかったようです。デモの家族で始め直せます。'}
            </p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                this.props.onReset();
                this.setState({ failed: false });
              }}
            >
              {live ? 'はじめの画面に戻る' : 'デモの家族で始め直す'}
            </button>
          </div>
        </main>
      </div>
    );
  }
}
