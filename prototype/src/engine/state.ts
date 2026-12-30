// 状態の作成・時間の進行・在庫（DESIGN.md 3-1・3-7・3-10）。
import type {
  AppState,
  Catalog,
  Dish,
  FavoriteDish,
  Household,
  HouseholdSettings,
  ISODate,
  Member,
  OnboardingInput,
  PlannedMeal,
  StepResult,
  StockLevel,
} from './types';
import { addDays, formatJa, weekStartOf, weekdayOf } from './dates';
import { seedFrom } from './rng';
import { dinnerDatesOfWeek, everyoneOut, ingredientsOf, isExtraDinner, mealDishes, mealOn, servingsFor, sortMeals } from './context';
import { planWeek } from './planner';
import { buildShoppingLists, FREEZE_NOTE } from './shopping';
import { excludedDishCount, householdNotices } from './safety';
import { addBotMessage, chatIds, clone, newBotMessages, normalizeJa, uniq } from './util';
import { addMealMessage, addWeekMessage, BTN_SHOPPING, BTN_TODAY, lastWeekSummaryText } from './messages';
import { mealTitle } from './text';
import { askCheckinIfDue } from './checkin';
import { ageMember, agedNote, portionOf } from './body';

export function defaultSettings(input: Pick<OnboardingInput, 'plan' | 'shoppingWeekdays' | 'extras'>): HouseholdSettings {
  const settings: HouseholdSettings = {
    plan: input.plan,
    dinnerWeekdays: [1, 2, 3, 4, 5],
    shoppingWeekdays: uniq(input.shoppingWeekdays).sort(),
    rakuPerWeek: 1,
    newPerWeek: 1,
    sidePolicy: 'side_or_soup',
    maxMinutes: {},
    allowUncertainWithExclusions: false,
  };
  // 初回設定で選んだ、あとから足した設定（選んだものだけを書く。ないものは読むときに既定）。
  const x = input.extras;
  if (x) {
    if (x.cuisines) settings.cuisines = { ...x.cuisines };
    if (x.spice) settings.spice = x.spice;
    if (x.meals) settings.meals = x.meals;
    if (x.breakfastStyle) settings.breakfastStyle = x.breakfastStyle;
    if (x.lunchStyle) settings.lunchStyle = x.lunchStyle;
    if (x.lunchCount !== undefined) settings.lunchCount = x.lunchCount;
    if (x.weeklyBudget !== undefined) settings.weeklyBudget = x.weeklyBudget;
    if (x.maxMinutes) settings.maxMinutes = { ...x.maxMinutes };
  }
  return settings;
}

/** 自由入力の定番（材料がわからない主菜）。 */
export function customDish(id: string, name: string): Dish {
  return {
    id,
    name,
    role: 'main',
    protein: 'none',
    genre: 'wa',
    minutes: 30,
    ingredients: [],
    kidFriendly: true,
    spicy: false,
    tags: ['custom'],
    custom: true,
  };
}

function buildHousehold(input: OnboardingInput, catalog: Catalog, today: ISODate): Household {
  const members: Member[] = input.members.map((m, i) => ({
    ...clone(m),
    id: `member_${i + 1}`,
  }));
  const favorites: FavoriteDish[] = uniq(input.favoriteDishIds)
    .filter((id) => catalog.dishById.has(id))
    .map((dishId) => ({ dishId }));
  const customDishes: Dish[] = [];
  const byName = new Map(catalog.dishes.map((d) => [normalizeJa(d.name), d.id]));
  for (const raw of input.customFavoriteNames) {
    const name = raw.trim();
    if (!name) continue;
    const known = byName.get(normalizeJa(name));
    if (known) {
      if (!favorites.some((f) => f.dishId === known)) favorites.push({ dishId: known });
      continue;
    }
    if (customDishes.some((d) => d.name === name)) continue;
    const dish = customDish(`custom_${customDishes.length + 1}`, name);
    customDishes.push(dish);
    favorites.push({ dishId: dish.id }); // 「うちの材料メモ」（overrides）をあとで付けられるように
  }
  return {
    id: `h_${seedFrom(JSON.stringify(input) + today).toString(36)}`,
    members,
    favorites,
    customDishes,
    settings: defaultSettings(input),
    createdAt: today,
  };
}

/** 来週の献立を作る日：来週の最初の献立日の材料を買う日の前日。 */
export function planDateForWeek(state: AppState, weekStart: ISODate): ISODate | null {
  const settings = state.household.settings;
  const dinners = dinnerDatesOfWeek(settings, weekStart);
  if (dinners.length === 0) return null;
  const first = dinners[0];
  let shop: ISODate = first; // 買い物日がなければ、献立日の当日を買い物日として扱う
  for (let i = 0; i <= 6; i++) {
    const d = addDays(first, -i);
    if (settings.shoppingWeekdays.includes(weekdayOf(d))) {
      shop = d;
      break;
    }
  }
  return addDays(shop, -1);
}

/**
 * その週の献立を、もう作ったか。献立の曜日でない日に自分で足した夕食（「いまある物で作る」の土曜など）だけなら、まだ作っていない
 * （それを数えると、その週の献立が作られなくなる）。
 */
function weekPlanned(s: AppState, weekStart: ISODate): boolean {
  return s.meals.some((m) => weekStartOf(m.date) === weekStart && !isExtraDinner(s.household.settings, m));
}

/**
 * 必要なら来週の献立を作る（state を書き換える）。作った週の月曜を返す。
 * now を付けると、作る日（最初の買い物日の前日）を待たずに作る（初回で今週の献立日が残っていないとき）。
 */
export function ensureUpcomingWeek(s: AppState, catalog: Catalog, now = false): ISODate | null {
  const next = addDays(weekStartOf(s.today), 7);
  if (weekPlanned(s, next)) return null;
  const planDate = planDateForWeek(s, next);
  if (!planDate || (!now && s.today < planDate)) return null;
  const meals = planWeek(s, catalog, next);
  if (meals.length === 0) return null;
  s.meals = sortMeals([...s.meals, ...meals]);
  return next;
}

/**
 * 今週の献立がまだない（読み込んだ状態、献立の曜日が週の後半だけ など）ときは、今週の作る日（最初の買い物日の前日）を
 * 過ぎていれば、今日以降の分を作る。作った週の月曜を返す（有料版は配信する）。
 */
function ensureCurrentWeek(s: AppState, catalog: Catalog): ISODate | null {
  const ws = weekStartOf(s.today);
  if (weekPlanned(s, ws)) return null;
  const planDate = planDateForWeek(s, ws);
  if (!planDate || s.today < planDate) return null;
  const meals = planWeek(s, catalog, ws, s.today);
  if (meals.length === 0) return null;
  s.meals = sortMeals([...s.meals, ...meals]);
  return ws;
}

// ---------------------------------------------------------------------------
// 在庫
// ---------------------------------------------------------------------------

/** 在庫を設定する。plenty にするときは acquiredOn を今日にする。 */
export function setStock(s: AppState, ingredientId: string, level: StockLevel, frozen = false): void {
  const it = s.inventory.find((i) => i.ingredientId === ingredientId);
  if (it) {
    it.level = level;
    if (level === 'plenty') {
      it.acquiredOn = s.today;
      it.frozen = frozen;
    }
    if (level === 'none') it.frozen = false;
    if (level === 'some') it.seenOn = s.today;
    else delete it.seenOn;
  } else {
    s.inventory.push({ ingredientId, level, acquiredOn: s.today, frozen: level === 'none' ? false : frozen });
  }
}

/** 「作った」→ その日の材料の在庫を1段階下げる。その日よりあとに、家にある量を聞いた食材は、そのまま（InventoryItem.seenOn）。 */
export function lowerStockForMeal(s: AppState, catalog: Catalog, meal: PlannedMeal): void {
  const ids = new Set<string>();
  for (const dish of mealDishes(s.household, catalog, meal)) for (const di of ingredientsOf(s.household, dish)) ids.add(di.ingredientId);
  for (const it of s.inventory) {
    if (!ids.has(it.ingredientId) || (it.seenOn && it.seenOn > meal.date)) continue;
    const ing = catalog.ingredientById.get(it.ingredientId);
    if (ing?.pantry) continue;
    if (it.level === 'plenty') it.level = 'some';
    else if (it.level === 'some') {
      it.level = 'none';
      it.frozen = false;
    }
  }
}

/** その献立日に、冷凍室から冷蔵室へ移す（前日の夜に解凍する）食材の名前。凍ったまま加熱する物（あさり・きのこなど）は除く。 */
export function frozenIngredientNames(s: AppState, catalog: Catalog, meal: PlannedMeal): string[] {
  return thawPlan(s, catalog, meal).flatMap((x) => x.names).filter((n, i, a) => a.indexOf(n) === i);
}

/** 料理ごとの、前日の夜に解凍する食材（解凍の連絡で「明日の〇〇用に」と、その食材を使う料理の名前を言うため）。 */
export function thawPlan(s: AppState, catalog: Catalog, meal: PlannedMeal): { dish: Dish; names: string[] }[] {
  const out: { dish: Dish; names: string[] }[] = [];
  const seen = new Set<string>();
  for (const dish of mealDishes(s.household, catalog, meal)) {
    const names: string[] = [];
    for (const di of ingredientsOf(s.household, dish)) {
      const ing = catalog.ingredientById.get(di.ingredientId);
      if (!ing || ing.pantry || ing.thaw === 'from_frozen' || seen.has(ing.id)) continue;
      const inv = s.inventory.find((i) => i.ingredientId === ing.id);
      const frozenStock = !!inv && inv.level !== 'none' && inv.frozen;
      const toldToFreeze = s.shopping.some((l) =>
        l.items.some(
          (it) =>
            it.ingredientId === ing.id &&
            it.forDates.includes(meal.date) &&
            it.notes.some((n) => n === FREEZE_NOTE || (n.startsWith(FREEZE_NOTE) && n.includes(formatJa(meal.date)))),
        ),
      );
      if (frozenStock || toldToFreeze) {
        names.push(ing.name);
        seen.add(ing.id);
      }
    }
    if (names.length > 0) out.push({ dish, names });
  }
  return out;
}

/** 明日の献立のために、冷凍室から冷蔵室へ移しておく物の連絡の文（移す物がなければ null）。有料版の配信と、スマホの通知で使う。 */
export function thawText(s: AppState, catalog: Catalog, tomorrow: PlannedMeal): string | null {
  const plan = thawPlan(s, catalog, tomorrow);
  if (plan.length === 0) return null;
  // その食材を使う料理の名前で言う（「明日のしらす丼用に、あさりを」のように、主菜の名前にしない）。
  const dishes = plan.slice(0, 2).map((x) => x.dish.name).join('と');
  const names = [...new Set(plan.flatMap((x) => x.names))];
  return `明日の${dishes}用に、${names.join('と')}を冷凍室から冷蔵室へ移しておいてください。`;
}

// ---------------------------------------------------------------------------
// 初回と時間の進行
// ---------------------------------------------------------------------------

/** 公開API：初回の質問の答えから状態を作る。 */
export function createInitialState(input: OnboardingInput, catalog: Catalog, today: ISODate): AppState {
  const household = buildHousehold(input, catalog, today);
  const s: AppState = {
    version: 1,
    today,
    household,
    meals: [],
    history: [],
    inventory: [],
    shopping: [],
    chat: [],
    proposals: [],
    seq: 0,
  };
  const ws = weekStartOf(today);
  s.meals = sortMeals(planWeek(s, catalog, ws, today));
  // 今週の献立日が残っていない（土曜に始めた など）ときは、すぐに来週の献立を作る（「すぐに献立が出る」体験のため）。
  const upcoming = ensureUpcomingWeek(s, catalog, s.meals.length === 0);
  s.shopping = buildShoppingLists(s, catalog);

  const thisWeek = s.meals.filter((m) => weekStartOf(m.date) === ws);
  const shownWeek = thisWeek.length > 0 ? ws : upcoming;
  const count = s.meals.filter((m) => weekStartOf(m.date) === shownWeek).length;
  const greeting = ['はじめまして。きめとくです。'];
  if (shownWeek) {
    greeting.push(
      `${shownWeek === ws ? '今週' : '来週'}の夕食${count}日分を決めておきました。何もしなければ、このまま確定します。`,
    );
    greeting.push('変えたい日は「別のに」、作れない日は「今日は無理」と送ってください。');
  } else {
    greeting.push('献立を作る日が近づいたら、夕食を決めてお知らせします。');
  }
  addBotMessage(s, greeting.join('\n'), { actions: [BTN_TODAY, BTN_SHOPPING] });

  const notices = householdNotices(household);
  addBotMessage(s, 'はじめに、大切なお知らせです。', {
    card: {
      kind: 'notice',
      level: notices.some((n) => n.level === 'warning') ? 'warning' : 'info',
      lines: notices.map((n) => n.text),
    },
  });
  const push = household.settings.plan === 'paid' ? true : undefined;
  if (shownWeek) addWeekMessage(s, catalog, shownWeek, { push });
  // 今週と来週を一度に作った（来週の作る日を過ぎてから始めた）ときは、来週の分も知らせる。
  if (upcoming && shownWeek !== upcoming) addWeekMessage(s, catalog, upcoming, { push });
  return s;
}

/**
 * 年齢を入れてから1年たった人の、年齢を1つ進める。必要な量が変わったら、これから作る夕食の量も直す（料理は変えない）。
 * 家族に知らせること（目的や食べる時間を直した・身長と体重を新しくしてほしい）を返す。
 */
function growOlder(s: AppState): string[] {
  const notes: string[] = [];
  let resized = false;
  s.household.members = s.household.members.map((m) => {
    const next = ageMember(m, s.today);
    if (next === m) return m;
    const note = agedNote(m, next);
    if (note) notes.push(note);
    resized ||= portionOf(m) !== portionOf(next);
    return next;
  });
  if (resized) for (const m of s.meals) if (m.date >= s.today && m.status === 'planned') m.servings = servingsFor(s.household, m.absentMemberIds);
  return notes;
}

/** 公開API：1日進める。 */
export function advanceDay(state: AppState, catalog: Catalog): StepResult {
  const s = clone(state);
  const before = chatIds(s);
  const yesterday = s.today;
  // 終わる日の除外の確認を残す（試用の記録の「除外の違反」は、過ぎた日をこのときの家族で数える。あとから家族や除外を
  // 足しても、足す前に過ぎた日を違反にしない）。
  const ending = mealOn(s, yesterday);
  if (ending) ending.safetyAtDayEnd = { dishIds: [...ending.dishIds], excluded: excludedDishCount(s.household, catalog, ending) };
  s.today = addDays(s.today, 1);
  const older = growOlder(s);
  const paid = s.household.settings.plan === 'paid';

  // 古い献立と、過ぎた提案を片づける（先週分は振り返りのために残す）。
  const keepFrom = addDays(weekStartOf(s.today), -7);
  s.meals = s.meals.filter((m) => m.date >= keepFrom);
  s.proposals = s.proposals.filter((p) => p.date >= s.today);

  // 前日の確認：無反応を「作った」とみなさない。1問だけ聞く。
  // みんな外で食べた日は、作る日ではなかったので聞かない（status は planned のまま。記録も付けない。主菜はまた献立に入れられる）。
  const ym = mealOn(s, yesterday);
  const askAbout = ym && ym.status === 'planned' && ym.dishIds.length > 0 && !everyoneOut(s.household, ym) ? ym : undefined;
  if (askAbout) askAbout.status = 'unconfirmed';

  const current = ensureCurrentWeek(s, catalog);
  const generated = ensureUpcomingWeek(s, catalog);
  s.shopping = buildShoppingLists(s, catalog);

  for (const text of older) addBotMessage(s, text);
  if (askAbout) {
    addBotMessage(s, `昨日の${mealTitle(s, catalog, askAbout)}は作りましたか？`, {
      card: { kind: 'meal', date: yesterday },
      actions: [
        { label: '作った', action: { type: 'cooked', date: yesterday } },
        { label: '作らなかった', action: { type: 'not_cooked', date: yesterday } },
      ],
    });
  }

  // 週末の質問（北極星「自分で考えた夕食は何日？」）：その週の最後の献立の日の翌日に1回だけ。「作りましたか？」のあと、
  // 配信の前に置く。有料版も配信ではなく、「作りましたか？」と同じふつうのメッセージ（LINE では同じ道で届く）。
  askCheckinIfDue(s, yesterday);

  if (paid) {
    // 作った週を配信する（今週の分が週の中で作られる設定でも、来週の分でも）。振り返りは最初の1通にだけ添える。
    let summary = lastWeekSummaryText(s, catalog) || undefined;
    for (const ws of [current, generated]) {
      if (!ws) continue;
      addWeekMessage(s, catalog, ws, { push: true, summary });
      summary = undefined;
    }
    // 今日の配信と解凍の連絡は、家で夕食を作る日だけ（みんな外で食べる日には送らない）。
    const cooking = (m: PlannedMeal | undefined): m is PlannedMeal => !!m && m.status === 'planned' && !everyoneOut(s.household, m);
    const todayMeal = mealOn(s, s.today);
    if (cooking(todayMeal)) addMealMessage(s, catalog, s.today, { push: true });
    const tomorrow = mealOn(s, addDays(s.today, 1));
    if (cooking(tomorrow)) {
      const thaw = thawText(s, catalog, tomorrow);
      if (thaw) addBotMessage(s, thaw, { card: { kind: 'meal', date: tomorrow.date }, push: true, hour: 20 });
    }
  }
  return { state: s, replies: newBotMessages(s, before) };
}
