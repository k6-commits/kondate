// エンジンの公開API。UI とサーバーはここから import する（内部モジュールを直接 import しない）。
// すべて純粋関数：入力の state を書き換えず、新しい state を返す。乱数は seed から作る。
//
// 実装は planner.ts / safety.ts / shopping.ts / replan.ts / parser.ts / conversation.ts / state.ts などに分け、
// ここで re-export する。シグネチャを変えるときは DESIGN.md と UI・サーバーも直すこと。

import type { AppState, Catalog, Dish } from './types';
import { findDishIn } from './context';

export * from './types';
export * from './dates';
export { createRng, seedFrom } from './rng';

// ----- 状態の作成と時間の進行 -----

/**
 * createInitialState(input, catalog, today): AppState
 *   初回の質問の答えから状態を作り、今日以降の今週分の献立と買い物リストを作る。最初のあいさつも chat に入れる。
 * advanceDay(state, catalog): StepResult
 *   1日進める。前日の献立の確認、週末の質問（その週の最後の献立の日の翌日に1回。下の「1週間の試用」）、
 *   来週の献立の作成（最初の買い物日の前日）、有料版の配信メッセージなどを行う。
 */
export { createInitialState, advanceDay } from './state';
/**
 * スマホの通知の文。mealLine(state, catalog, meal): string — 1日の献立を1行で（「鶏の照り焼き／キャベツの塩もみ（25分）」）。
 * thawText(state, catalog, tomorrow): string | null — 前の日に、冷凍室から冷蔵室へ移しておく物の連絡（なければ null）。
 */
export { thawText } from './state';
export { mealLine } from './text';

// ----- 献立 -----

/**
 * generateWeekMeals(state, catalog, weekStart, fromDate?): PlannedMeal[]
 *   weekStart（月曜）の週の献立を作る。fromDate より前の日は作らない（初回は今日から）。
 * alternativesFor(state, catalog, date, count?): string[][]
 *   その日の差し替え候補（既定2つ）。各候補は dishIds の配列。
 */
export { generateWeekMeals, alternativesFor } from './planner';
/**
 * isExtraDinner(settings, meal): boolean — 献立の曜日でない日に、家族が自分で足した夕食か（「いまある物で作る」で選んだ土曜など）。
 * droppedMealsText(state, catalog, meals): string — 作り直しで外したその日の知らせ（画面の知らせを、トークの返事と同じ言い方にするため）。
 */
export { isExtraDinner } from './context';
export { droppedMealsText } from './replan';

/**
 * checkDishSafety(dish, household, catalog): SafetyResult — 世帯の除外条件に照らした料理の判定。
 * householdNotices(household): Notice[] — 世帯に出す注意（免責、乳児のはちみつ、窒息、重いアレルギーは対象外 など）。
 * textExclusionTargets(text, catalog): TextExclusionTargets — 自由入力の除外の語が、どのアレルゲン・食材・料理に当たるか
 *   （登録のときに「当たる食材：…」「当たる食材はありません」を見せるため）。
 * allergensOfText(text): AllergenId[] — 自由入力の語がアレルゲンの名前なら、その id（「甲殻類アレルギー」→ えび・かに）。
 */
export { checkDishSafety, householdNotices, textExclusionTargets } from './safety';
export type { TextExclusionTargets } from './safety';
export { allergensOfText } from './context';

/** 料理を引く（世帯の自由入力の定番も含む）。 */
export function findDish(state: AppState, catalog: Catalog, dishId: string): Dish | undefined {
  return findDishIn(state.household, catalog, dishId);
}

// ----- 買い物 -----

/** buildShoppingLists(state, catalog): ShoppingList[] — 献立と在庫から買い物リストを作り直す。既存リストのチェック状態は引き継ぐ。 */
export { buildShoppingLists } from './shopping';
/** あとから足した設定（国の料理・辛さ・食事・お昼の人数・予算・買い物のしかた）を読む関数。 */
export {
  BREAKFAST_LABEL,
  BUDGET_STEPS,
  CUISINE_LEVEL_LABEL,
  DEFAULT_CUISINES,
  DEFAULT_WORLD,
  LUNCH_COUNT_MAX,
  LUNCH_LABEL,
  MEALS_LABEL,
  SHOPPING_PACES,
  SPICE_LABEL,
  WORLD_DAYS,
  breakfastStyleOf,
  budgetOf,
  cookTimeOf,
  cuisineLevel,
  cuisinesOf,
  daysPerTrip,
  lunchCountOf,
  lunchStyleOf,
  mealsOf,
  paceOf,
  paceWeekdays,
  spiceOf,
  withCookTime,
  withDinnerWeekdays,
  withinAccess,
  worldOf,
} from './settings';
export type { ShoppingPace } from './settings';
/**
 * 国をえらぶ・料理パスポート。
 * countryDishes(state, catalog, country, opts?): Dish[] — その国の主菜のうち、今の家族に出せるもの（合う順）。
 * passportOf(state, catalog): Passport — 作った国のスタンプ（作った記録から毎回数える。別に保存しない）。
 * nextStamp(state, catalog): NextStamp | null — 次にスタンプがたまる日の献立、または、すすめる料理。
 * planDishDate(state, catalog, dishId): ISODate | null — その料理を献立に入れるなら、どの日か（［11/12(木)の献立に入れる］）。
 * dishWarnings(state, catalog, dishId): string[] — 献立に入れる前に見せる、その料理の注意（要確認・はちみつ・辛さ）。
 * dishAccess(household, catalog, dish): Access — 料理の材料の買いやすさ（近所のスーパー・大きめの店・通販）。
 * 献立に「国の料理の日」を入れるのは planner.ts（settings.world がある世帯だけ）。選んだ料理を献立に入れるのは applyAction の plan_dish。
 */
export { countryDishes, dishWarnings, nextStamp, planDishDate } from './world';
export type { NextStamp } from './world';
export { passportOf } from './passport';
export type { Passport, PassportStamp } from './passport';
export { dishAccess } from './context';
/**
 * 作り方（料理モード）。手順の文は Catalog.recipes（data/recipes）、量は食べる人数分。
 * recipesOfMeal(state, catalog, meal): CookingRecipe[] — その日の献立の料理の作り方（主菜・副菜・汁物の順）。みんな外で食べる日は []。
 * recipeOfDish(state, catalog, dishId): CookingRecipe | null — 献立に入れる前に見る作り方（家族みんなで食べる量）。
 * recipeFor(household, catalog, dish, servings, kidServings): CookingRecipe — 上の2つのもと。kidServings は、servings のうち子どもの分
 *   （辛みは、子どもの分を取り分けてから入れるので、残りの大人の分だけの量にする）。steps が空なら、作り方がない
 *   （自由入力の定番・材料を変えた定番。材料は出す）。
 * amountText(ingredient, amount): string — 量の書き方（「大さじ1と1/2」「260g（約1/4玉）」「3切れ」）。
 */
export { amountText, recipeFor, recipeOfDish, recipesOfMeal } from './recipe';
export type { CookingRecipe, CookingStep, RecipeAmount } from './recipe';
/**
 * 今週のおすすめ：1週間の案を3つ（世界めぐり・節約・早く作れる）作り、家族は1つ選ぶ。案を決めるまで、state は変わらない。
 * osusumeWeeks(state, weekdays?) / defaultOsusumeWish(state) — 決められる週（今週の残り・来週）と、はじめに入れておく希望。
 * useUpChoices(state, catalog, wish) — 「使い切りたい物」の選択肢。osusumeKeptDates(…) — 残せる「自分で決めた日」。
 * osusumePlans(state, catalog, wish, opts?): { plans, misses } — 3つの案（アレルギー・予算を確かめたものだけ）と、出せなかった案（足りない額）。
 * osusumeOptions(…, plan, date) / swapOsusumeDay(…, plan, date, dishIds) — 1日だけ替える。
 * askOsusume(state, catalog, wish, plan, text): OsusumeAnswer — 書いてもらった希望（「もっとさっぱり」「魚を増やして」）で直す。
 * checkOsusumePlan(…): string | null — 案を、今の家族と献立で確かめる。decideOsusume(…): OsusumeDecision — 案に決めて、献立・買い物・設定に入れる。
 * osusumeState(…) — 案を入れた状態（絵や時間を出すため。保存しない）。osusumeStoreCost(…) — パックで買うときの合計の目安。
 */
export {
  OSUSUME_THEMES,
  checkOsusumePlan,
  decideOsusume,
  defaultOsusumeWish,
  osusumeKeptDates,
  osusumeMemory,
  osusumeOptions,
  osusumePlans,
  osusumeState,
  osusumeStoreCost,
  osusumeWeeks,
  swapOsusumeDay,
  titleOf as osusumeTitle,
  useUpChoices,
} from './osusume';
export type {
  OsusumeDecision,
  OsusumeMiss,
  OsusumeOptions,
  OsusumePlan,
  OsusumeResult,
  OsusumeWeek,
  OsusumeWish,
  UseUpChoice,
} from './osusume';
export { ASK_EXAMPLES, askOsusume } from './osusume-ask';
export type { OsusumeAnswer } from './osusume-ask';
/**
 * 今週のおすすめを AI に選んでもらう（名前・アレルギーは送らない。サーバーと、デモ版の画面で使う）。
 * osusumeAiRequest(state, catalog, wish, rules, opts?) / osusumeAskRequest(state, catalog, wish, plan, text, mask) — 送る内容。
 * osusumeAiPrompt(req, catalog): { system, user } — AI に渡す文。readOsusumePlans / readOsusumeChanges(value, req, catalog) — 答えの読み方。
 * osusumeAiPlans(state, catalog, wish, rules, answer, opts?): OsusumeResult — 答えから作った3つの案（確かめたものだけ。だめなら計算の案）。
 * askOsusumeWithAi(state, catalog, wish, plan, text, answer): OsusumeAnswer — 答えで直した案。
 */
export {
  OSUSUME_LIMITS,
  OSUSUME_TEXT_MAX,
  askOsusumeWithAi,
  osusumeAiPlans,
  osusumeAiPrompt,
  osusumeAiRequest,
  osusumeAskRequest,
  readOsusumeChanges,
  readOsusumePlans,
} from './osusume-ai';
export type { OsusumeAiChanges, OsusumeAiPlans, OsusumeAiRequest } from './osusume-ai';
/**
 * いまある物で作る：家にある食材を選んでもらい、いま作れる料理と、あと1品買えば作れる料理を出す。決めるまで、state は変わらない。
 * fridgeDays(state): ISODate[] — 夕食を決められる日（今日と、これからの献立の日。献立の曜日でない今日・明日も）。
 * fridgeFoods(state, catalog, date): FridgeGroup[] — 選ぶ食材（前の買い物から、のこりは売り場ごと。使える料理の多い順）。
 * fridgeDishes(state, catalog, date, picks): FridgeResult — 家にある物だけで作れる料理・あと1品で作れる料理・何を買うとよいか。
 * fridgeMeal(state, catalog, choice): FridgeMeal | null — その料理に決めたら、その日の夕食がどうなるか（副菜・使う量・買う物）。
 * decideFridge(state, catalog, choice): FridgeDecision — その日の夕食に決める（選んだ物を在庫に入れ、献立と買い物リストを直す）。
 * readFoodText(text, catalog): FoodText — 書いてもらった食材（「キャベツ、にんじん少し」）。whyNoCard(state, catalog, date, id): NoCardReason — 札にない食材の、選べないわけ。
 * swapSentences(foods, without) / mealSwapSentences(catalog, meal) — 替えた材料・入れない物の言い方（返事・カード・画面で同じ文）。
 * putBackText(…) / savedText(…) — ほかの日の分が足りなくて買い物リストに入れた物・買わなくてよくなった物の言い方。
 */
export { decideFridge, fridgeDays, fridgeDishes, fridgeFoods, fridgeMeal, putBackText, savedText, whyNoCard } from './fridge';
export { readFoodText } from './fridge-words';
export type { FoodText } from './fridge-words';
export { mealSwapSentences, swapSentences } from './text';
export type {
  FridgeBuy,
  FridgeChoice,
  FridgeDecision,
  FridgeDish,
  FridgeFood,
  FridgeGroup,
  FridgeGroupKey,
  FridgeMeal,
  FridgeNeed,
  FridgePick,
  FridgeResult,
  NoCardReason,
  NoDishReason,
} from './fridge';
/** 夕食のほかの食事（朝ごはん・お弁当・お昼）。 */
export { EXTRA_SLOT_LABEL, extraSlotsOf, extrasOn, slotAmount } from './extras';
export type { ExtraMeal, ExtraSlot } from './extras';
/** 体に合わせる（パーソナル）：1日に必要な量・目的・食べる時間・1人分の大きさ。 */
export {
  ACTIVITIES,
  CARES,
  EAT_HOURS,
  GOALS,
  GOAL_LABEL,
  SEXES,
  askOf,
  backNote,
  bandAt,
  bmiOf,
  bodyRangeOf,
  canCare,
  dinnerKcal,
  eatHourChoices,
  firstBody,
  firstWindow,
  fitBody,
  fitWindow,
  goalChoices,
  hasPersonal,
  isPersonal,
  needOf,
  needsCheck,
  noteBody,
  portionOf,
  slimWeight,
  targetOf,
  usualSize,
  wasChecked,
  weightRange,
  windowSkipsBreakfast,
  zonesOf,
} from './body';
export type { BodyAsk, BodyRange, Zone } from './body';
/** 体に合わせる：夕食の盛りつけと、その日に食べた量。 */
export { EAT_SLOTS, canBeUsual, dinnerOn, goOf, hidesNumbers, personDay, planFor, platingOn, quickFoodsFor, recordEaten, recordWeight, usualRice } from './intake';
export type { PersonDay, Plate, Plating, SlotDay } from './intake';
/** followDinner(state, catalog, memberId, hour) — 今夜の献立を食べない（食べる）と記録した人の分を、作る量・買い物に合わせる。 */
export { followDinner } from './replan';
/** 金額の目安。 */
export { dishCost, listCost, mealCost, weekCost, yenText, roundYen, dinnerBudgetPerServing } from './cost';
export type { WeekCost } from './cost';

// ----- 会話 -----

/** parseMessage(text, ctx): ParsedCommand[] — ルールベースで話し言葉を解釈する（LLM がないときもこれで動く）。 */
export { parseMessage } from './parser';

/**
 * handleUserText(state, catalog, text, parsed?, opts?): StepResult
 *   利用者の書き込みを処理する。parsed を渡せばそれを使い（サーバーの LLM の結果など）、なければ parseMessage を使う。
 *   利用者の発言と bot の返事を state.chat に追加する。parsed は validateCommands で検証し、使えなければ parseMessage に戻る。
 *   parsed の見るだけの命令（show_today・show_shopping）に日付がなければ、ルールで読んだ日付で補う（「明日の夕飯なに？」）。
 *   opts.senderId：書き込んだ人（member の id。画面の「送る人」）。人を書かない「明日飲み会」「今日はいらない」をこの人の欠席にする
 *   （なければ、誰の分かを聞き返す）。直前の提案への「はい」「そのまま」、聞き返しへの名前だけの答え（「パパ」）も、ここで読む。
 * applyAction(state, catalog, action): StepResult — ボタン（postback）の処理。
 * validateCommands(state, catalog, parsed): ParsedCommand[] — LLM の解釈の検証（マスタにない id・不正な日付を捨てる）。
 */
export { handleUserText, applyAction, validateCommands } from './conversation';
export type { UserTextOptions } from './conversation';
/**
 * UNREADABLE_REPLY — 読み取れなかったときの返事の書き出し（「すみません、うまく読み取れませんでした。」）。
 * 試用の記録は、この返事のすぐ前の書き込みを「読み取れなかった書き込み」に数える。画面が AI に頼むかを決めるときも、これで見分ける。
 */
export { UNREADABLE_REPLY } from './conversation';

// ----- 1週間の試用 -----

/**
 * 週末の質問（北極星「自分で考えた夕食は何日？」）は、advanceDay がその週の最後の献立の日の翌日に1回だけ出す
 * （［0日］…［N日］のボタン＝ weekly_checkin。N はみんな外で食べた日を除いた献立の日）。答えは applyAction の weekly_checkin と、
 * handleUserText の数だけの書き込み（「2」「2日」「全部」など。週末の質問がいちばん新しい答え待ちの質問のとき）で state.checkins に
 * 記録する。weeklySummary の checkin と、振り返りの文（「自分で考えた日（週末の質問）：2日／5日」）にも出る。
 *
 * trialReport(state, catalog, opts?): TrialReport — 試用の記録（名前を入れずに数える。opts.includeTexts で読み取れなかった
 *   書き込みの文を入れるか（既定 false。入れるときも呼び名は「〇〇」）、opts.clock で日付の進め方を記す）。数え方と weeklySummary
 *   との関係は trial.ts の先頭。
 * formatTrialReport(report): string — 家族が送る文（読める行 + 集計ページが読む「きめとく試用データ:{JSON}」の1行。
 *   TRIAL_MAX_REPORT_LENGTH（4500字）まで。超えるときは古い書き込みの文から外す）。
 * parseTrialReports(text): { reports, errors } — 貼り付けた文から記録をすべて取り出す（集計ページで使う。途中の改行も読む）。
 * checkTrialReport(value): string | null — 記録の形を確かめる（使えなければ、わけ）。
 * checkinQuestionWeek(message): ISODate | undefined — 週末の質問のメッセージ（［0日］…のボタンつき）なら、その週の月曜。
 * CHECKIN_SUMMARY_LABEL — 振り返りの見出し「自分で考えた日（週末の質問）」（画面の振り返りも、この言い方で出す）。
 */
export { checkinQuestionWeek, CHECKIN_SUMMARY_LABEL } from './checkin';
export {
  trialReport,
  formatTrialReport,
  parseTrialReports,
  checkTrialReport,
  TRIAL_REPORT_VERSION,
  TRIAL_REPORT_MARKER,
  TRIAL_MAX_TEXTS,
  TRIAL_MAX_TEXT_LENGTH,
  TRIAL_MAX_REPORT_LENGTH,
  TRIAL_MAX_CHECKINS,
} from './trial';
export type { TrialReport, TrialReportOptions, TrialClock } from './trial';

// ----- 振り返り -----

/**
 * weeklySummary(state, catalog, weekStart): WeeklySummary
 * renderCardText(state, catalog, card): string — カードの中身をテキストにする（LINE やテストで使う）。
 */
export { weeklySummary, renderCardText } from './summary';
