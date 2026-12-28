// 今週の献立（と、できていれば来週）。いちばん上に、その週の夕食をひと目で見る一覧（押すと、その日へ）。
// 差し替え・今日は無理・作った・反応をここから押せる。終わった週の振り返りは、これからの献立のじゃまをしないように、日の下に置く。
// 夕食のほかの食事（朝ごはん・お弁当・お昼）を決める家族には、日ごとに夕食の下に添える。いちばん下に、その週の食費の目安。
import { useEffect, useState } from 'react';
import type { Action, AppState, Catalog, ExtraMeal, ISODate, PlannedMeal } from '../../engine';
import {
  COUNTRIES,
  COUNTRY_LABEL,
  EXTRA_SLOT_LABEL,
  WEEKDAY_JA,
  addDays,
  alternativesFor,
  budgetOf,
  extrasOn,
  findDish,
  formatJa,
  fridgeDays,
  mealsOf,
  passportOf,
  weekCost,
  weekStartOf,
  weekdayOf,
  weeklySummary,
} from '../../engine';
import { dishArt, mealArt } from '../art';
import { REACTIONS, SERVINGS_NOTE, cls, dishNames, hasPartialServings, nobodyEats } from '../lib';
import { worldText } from '../world';
import { Art, ArtCluster } from './Art';
import { Breaks } from './Breaks';
import { SummaryBody } from './ChatCard';
import { Icon } from './Icon';
import { MealDetails, RakuBadge, StatusBadge, statusBadgeShown } from './MealDetails';
import { MealNames, NameText } from './NameText';
import { CostMeter, PRICE_SHORT_NOTE, USE_COST_NOTE, extrasLabelOf } from './SettingsFields';
import { Sheet, scrollInSheet } from './Sheet';

/** 夕食のほかの食事の1行の中身（「鶏の照り焼き弁当（2人分）」）。朝ごはんは家族みんなの分なので、人数は書かない。 */
function extraText(x: ExtraMeal): string {
  return x.slot === 'breakfast' ? x.dish.name : `${x.dish.name}（${x.servings}人分）`;
}

/** 夕食のほかの食事の1行（「お弁当：鶏の照り焼き弁当（2人分）」）。 */
export function extraLine(x: ExtraMeal): string {
  return `${EXTRA_SLOT_LABEL[x.slot]}：${extraText(x)}`;
}

/** 日のカードを、画面のいちばん上まで送る（instant：開いたときは、動きを付けずに送る）。 */
function showDay(date: ISODate, instant = false): HTMLElement | null {
  const el = document.getElementById(`day-${date}`);
  scrollInSheet(el, instant);
  return el;
}

export function WeekSheet({
  state,
  catalog,
  weekStart,
  day = null,
  jump,
  onWeekChange,
  onAction,
  onCook,
  onOpenOsusume,
  onOpenFridge,
  onOpenWorld,
  onOpenPassport,
  onBack,
}: {
  state: AppState;
  catalog: Catalog;
  weekStart: ISODate | null;
  /** はじめに見せる日（トークの上の帯から開いたとき）。なければ、いちばん上から見せる。 */
  day?: ISODate | null;
  /** 開いたままで、その日へ送り直すときに変える数（Mac のアプリの広い窓。トークの横に、いつも出しているので）。 */
  jump?: number;
  onWeekChange: (weekStart: ISODate) => void;
  onAction: (action: Action) => void;
  /** その日の作り方（料理モード）を開く。 */
  onCook: (date: ISODate) => void;
  /** 「今週のおすすめ」（3つの案から選んで、1週間をまとめて決める）を開く。 */
  onOpenOsusume: () => void;
  /** 「いまある物で作る」（家にある食材から、作れる料理を選ぶ）を開く。date は、その日の夕食を選ぶとき。 */
  onOpenFridge: (date: ISODate | null) => void;
  onOpenWorld: () => void;
  onOpenPassport: () => void;
  onBack: () => void;
}) {
  const thisWeek = weekStartOf(state.today);
  const nextWeek = addDays(thisWeek, 7);
  const lastWeek = addDays(thisWeek, -7);
  const mealsOf = (ws: ISODate) => state.meals.filter((m) => weekStartOf(m.date) === ws);
  const hasNext = mealsOf(nextWeek).length > 0;
  // 今週の献立日がもう残っていない（すべて過ぎた、または今週の献立がない）。
  const thisWeekOver = mealsOf(thisWeek).every((m) => m.date < state.today);
  const shown =
    weekStart === lastWeek && mealsOf(lastWeek).length > 0
      ? lastWeek // トークに残っている先週のカードから開いた
      : weekStart === nextWeek && hasNext
        ? nextWeek
        : weekStart === thisWeek
          ? thisWeek
          : thisWeekOver && hasNext
            ? nextWeek // メニューから開いた日曜など：これからの献立がある週を開く
            : thisWeek;
  const meals = mealsOf(shown);
  const lastHasRecord = weeklySummary(state, catalog, lastWeek).plannedDays > 0;
  // 来週を開いたときは、終わった今週の振り返りを上に出す（トークの「今週の献立」の返事と同じ）。
  const thisWeekSummary = shown === nextWeek && thisWeekOver && weeklySummary(state, catalog, thisWeek).plannedDays > 0;
  const shownDone = meals.length > 0 && meals.every((m) => m.date < state.today);
  const when = shown === nextWeek ? '来週' : shown === lastWeek ? '先週' : '今週';
  const title = `${when}の献立`;
  const fridge = fridgeDays(state);

  // 開いたときと、開いたままその日を選び直したときだけ（日を変えた・作ったを押したあとには動かさない）。
  useEffect(() => {
    if (day) showDay(day, true);
  }, [jump]);

  return (
    <Sheet id="week" title={title} onBack={onBack}>
      <div className="sheet-tools">
        <div className="seg" role="group" aria-label="表示する週">
          <button type="button" className="seg-btn" aria-pressed={shown === thisWeek} onClick={() => onWeekChange(thisWeek)}>
            今週
          </button>
          <button
            type="button"
            className="seg-btn"
            aria-pressed={shown === nextWeek}
            disabled={!hasNext}
            onClick={() => onWeekChange(nextWeek)}
          >
            来週
          </button>
        </div>
        <span className="range num">
          {formatJa(shown)}〜{formatJa(addDays(shown, 6))}
        </span>
      </div>
      {!hasNext && shown !== lastWeek ? <p className="hint">来週の献立は、来週の最初の買い物日の前日にできます。</p> : null}

      {meals.length === 0 ? <p className="empty">この週の献立はまだありません。</p> : <WeekStrip state={state} catalog={catalog} meals={meals} />}
      <button type="button" className="link-row os-open" onClick={onOpenOsusume}>
        <Art name="calendar" size={44} />
        <span className="link-text">
          <span className="link-name">今週のおすすめ</span>
          <span className="link-note">3つの案から選ぶだけで、1週間が決まります</span>
        </span>
        <Icon name="next" size={20} />
      </button>
      <button type="button" className="link-row" onClick={() => onOpenFridge(null)}>
        <Art name="fridge" size={44} />
        <span className="link-text">
          <span className="link-name">いまある物で作る</span>
          <span className="link-note">家にある食材から、作れる料理を探します</span>
        </span>
        <Icon name="next" size={20} />
      </button>
      <WorldLinks state={state} catalog={catalog} onOpenWorld={onOpenWorld} onOpenPassport={onOpenPassport} />
      {meals.length > 0 ? (
        <ol className="days">
          {meals.map((m) => (
            <DayCard
              key={`${m.date}|${m.dishIds.join(',')}|${m.status}`}
              state={state}
              catalog={catalog}
              meal={m}
              onAction={onAction}
              onCook={() => onCook(m.date)}
              onFridge={fridge.includes(m.date) ? () => onOpenFridge(m.date) : undefined}
            />
          ))}
        </ol>
      ) : null}

      {thisWeekSummary ? (
        <section className="panel" aria-label="今週の振り返り">
          <h3 className="panel-title">今週の振り返り</h3>
          <SummaryBody weekStart={thisWeek} state={state} catalog={catalog} />
        </section>
      ) : null}
      {shownDone ? (
        <section className="panel" aria-label="この週の振り返り">
          <h3 className="panel-title">この週の振り返り</h3>
          <SummaryBody weekStart={shown} state={state} catalog={catalog} />
        </section>
      ) : null}
      {meals.length > 0 ? <WeekCostPanel state={state} catalog={catalog} weekStart={shown} label={`${when}の食費の目安`} /> : null}
      {shown === thisWeek && lastHasRecord ? (
        <section className="panel" aria-label="先週の振り返り">
          <h3 className="panel-title">先週の振り返り</h3>
          <SummaryBody weekStart={lastWeek} state={state} catalog={catalog} />
        </section>
      ) : null}
      {meals.length > 0 && hasPartialServings(state.household.members) ? <p className="hint">{SERVINGS_NOTE}</p> : null}
    </Sheet>
  );
}

/** 週の一覧に出す、その日の主菜の名前（みんな外で食べる日・料理のない日は、そう書く）。 */
function mainName(state: AppState, catalog: Catalog, meal: PlannedMeal): string {
  if (nobodyEats(state, meal)) return '夕食なし';
  const id = meal.dishIds[0];
  return id ? (findDish(state, catalog, id)?.name ?? id) : '外食など';
}

/** その週の夕食をひと目で見る一覧（曜日・絵・主菜の名前）。押すと、その日のカードへ送る。 */
function WeekStrip({ state, catalog, meals }: { state: AppState; catalog: Catalog; meals: PlannedMeal[] }) {
  return (
    <ol className="wk-strip" aria-label="この週の夕食">
      {meals.map((m) => {
        const isToday = m.date === state.today;
        const cooked = m.status === 'cooked' && !nobodyEats(state, m);
        const name = mainName(state, catalog, m);
        return (
          <li key={m.date} className={cls('wk', isToday && 'is-today', m.date < state.today && 'is-past')}>
            <button
              type="button"
              className="wk-btn"
              aria-current={isToday ? 'date' : undefined}
              aria-label={`${formatJa(m.date)}${cooked ? '（作った）' : ''} ${name}`}
              onClick={() => showDay(m.date)?.focus({ preventScroll: true })}
            >
              <span className="wk-wd">{isToday ? '今日' : WEEKDAY_JA[weekdayOf(m.date)]}</span>
              <span className="wk-art">
                <ArtCluster names={mealArt(state, catalog, m)} size={50} />
                {cooked ? (
                  <span className="wk-done">
                    <Icon name="check" size={13} />
                  </span>
                ) : null}
              </span>
              <span className="wk-name">
                <NameText name={name} />
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** 世界の料理と料理パスポートへの入口。今の選び方と、めぐった国の数を添える。 */
function WorldLinks({
  state,
  catalog,
  onOpenWorld,
  onOpenPassport,
}: {
  state: AppState;
  catalog: Catalog;
  onOpenWorld: () => void;
  onOpenPassport: () => void;
}) {
  const { stamps } = passportOf(state, catalog);
  return (
    <div className="world-links">
      <button type="button" className="world-link" onClick={onOpenWorld}>
        <Art name="tortilla" size={36} />
        <span className="link-text">
          <span className="link-name">世界の料理</span>
          <span className="link-note">{worldText(state.household.settings) ?? '国をえらぶ'}</span>
        </span>
      </button>
      <button type="button" className="world-link" onClick={onOpenPassport}>
        <Art name="notebook" size={36} />
        <span className="link-text">
          <span className="link-name">
            料理
            <wbr />
            パスポート
          </span>
          <span className="link-note num">
            {stamps.length}/{COUNTRIES.length}か国
          </span>
        </span>
      </button>
    </div>
  );
}

/**
 * その週の食費の目安（夕食と、夕食のほかの食事の材料費）。予算があれば、予算と比べる棒も出す。値段の目安がわかる材料が
 * まだなく、予算もなければ出さない（「約0円」と言わない）。
 */
function WeekCostPanel({ state, catalog, weekStart, label }: { state: AppState; catalog: Catalog; weekStart: ISODate; label: string }) {
  const cost = weekCost(state, catalog, weekStart);
  const budget = budgetOf(state.household.settings);
  if (cost.total <= 0 && budget === null) return null;
  return (
    <section className="panel week-cost" aria-label={label}>
      <CostMeter label={label} cost={cost} budget={budget} extrasLabel={extrasLabelOf(state.household.settings)} />
      <p className="hint">
        <Breaks text={USE_COST_NOTE} />
      </p>
      <p className="hint">{PRICE_SHORT_NOTE}</p>
    </section>
  );
}

/** その日の、夕食のほかの食事（食事が「夕食だけ」なら出さない）。 */
function ExtraLines({ state, catalog, date }: { state: AppState; catalog: Catalog; date: ISODate }) {
  if (mealsOf(state.household.settings) === 'dinner') return null;
  const extras = extrasOn(state.household, catalog, date);
  if (extras.length === 0) return null;
  return (
    <ul className="extras" aria-label={`${formatJa(date)}の夕食のほかの食事`}>
      {extras.map((x) => (
        <li key={x.slot} className="extra-line">
          <Art name={dishArt(x.dish, catalog)[0] ?? null} size={38} />
          <span className="extra-key">
            {EXTRA_SLOT_LABEL[x.slot]}
            <span className="sr-only">：</span>
          </span>
          <span className="extra-name">
            <NameText name={extraText(x)} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function DayCard({
  state,
  catalog,
  meal,
  onAction,
  onCook,
  onFridge,
}: {
  state: AppState;
  catalog: Catalog;
  meal: PlannedMeal;
  onAction: (a: Action) => void;
  onCook: () => void;
  /** この日の夕食を、いまある物から選ぶ（選べない日は undefined）。 */
  onFridge?: () => void;
}) {
  const [alts, setAlts] = useState<string[][] | null>(null);
  const today = state.today;
  const date = meal.date;
  const isToday = date === today;
  const isPast = date < today;
  // みんな外で食べる日は、作る・替えるボタンを出さない（だれかが食べることになったら、トークで知らせると戻る）。
  const none = nobodyEats(state, meal);
  const open = !none && (meal.status === 'planned' || meal.status === 'unconfirmed');
  const editable = date >= today && open;
  const canCook = meal.dishIds.length > 0 && date <= today && open;
  const canSkip = canCook && isPast;
  const canImpossible = isToday && open && meal.status === 'planned' && meal.kind !== 'raku';

  return (
    <li id={`day-${date}`} className={cls('day', isToday && 'is-today', isPast && 'is-past')} data-date={date} tabIndex={-1}>
      <header className="day-head">
        <span className="day-date num">{formatJa(date)}</span>
        {isToday ? <span className="badge badge--today">今日</span> : null}
        {meal.kind === 'raku' && !none ? <RakuBadge /> : null}
        {meal.country && !none ? <span className="badge badge--land">{COUNTRY_LABEL[meal.country]}の日</span> : null}
        {statusBadgeShown(state, meal) ? <StatusBadge meal={meal} /> : null}
      </header>
      <MealDetails state={state} catalog={catalog} meal={meal} onCook={onCook} />
      <ExtraLines state={state} catalog={catalog} date={date} />
      {canCook || canSkip || canImpossible || editable ? (
        <div className="day-actions">
          {canCook ? (
            <button type="button" className="btn btn--primary" onClick={() => onAction({ type: 'cooked', date })}>
              作った
            </button>
          ) : null}
          {canSkip ? (
            <button type="button" className="btn" onClick={() => onAction({ type: 'not_cooked', date })}>
              作らなかった
            </button>
          ) : null}
          {canImpossible ? (
            <button type="button" className="btn" onClick={() => onAction({ type: 'today_impossible', date })}>
              今日は無理
            </button>
          ) : null}
          {editable ? (
            <button
              type="button"
              className="btn"
              aria-expanded={alts !== null}
              onClick={() => setAlts(alts ? null : alternativesFor(state, catalog, date, 2))}
            >
              差し替え
            </button>
          ) : null}
        </div>
      ) : null}
      {alts && editable ? (
        <div className="alts" role="group" aria-label={`${formatJa(date)}の別の案`}>
          {alts.length === 0 ? (
            <p className="hint">ほかに合う料理が見つかりませんでした。</p>
          ) : (
            alts.map((option, i) => {
              const dishes = option.map((id) => findDish(state, catalog, id));
              const minutes = Math.max(0, ...dishes.map((d) => d?.minutes ?? 0)) + 5 * Math.max(0, dishes.length - 1);
              return (
                <button
                  key={option.join(',')}
                  type="button"
                  className="alt-option"
                  onClick={() => {
                    setAlts(null);
                    onAction({ type: 'choose_alternative', date, dishIds: option });
                  }}
                >
                  <ArtCluster names={dishes[0] ? dishArt(dishes[0], catalog) : []} size={48} />
                  <span className="alt-body">
                    <span className="alt-no num">案{i + 1}</span>
                    <span className="alt-names">
                      <MealNames names={dishNames(state, catalog, option)} />
                    </span>
                  </span>
                  <span className="alt-min num">{minutes}分</span>
                </button>
              );
            })
          )}
          {onFridge ? (
            <button type="button" className="alt-fridge" onClick={onFridge}>
              <Art name="fridge" size={48} />
              <span>いまある物から選ぶ</span>
              <Icon name="next" size={18} />
            </button>
          ) : null}
          <button type="button" className="text-btn" onClick={() => setAlts(null)}>
            やめる
          </button>
        </div>
      ) : null}
      {/* みんな外で食べる日は、記録の印と同じく反応も出さない（夕食なしの日。振り返りにも数えない）。 */}
      {meal.status === 'cooked' && !none ? <Reactions state={state} meal={meal} onAction={onAction} /> : null}
    </li>
  );
}

function Reactions({ state, meal, onAction }: { state: AppState; meal: PlannedMeal; onAction: (a: Action) => void }) {
  const record = state.history.find((r) => r.date === meal.date && r.status === 'cooked');
  const current = (memberId: string) => record?.reactions.find((r) => r.memberId === memberId)?.reaction;
  if (state.household.settings.plan === 'paid') {
    const eaters = state.household.members.filter((m) => m.ageBand !== 'infant' && !meal.absentMemberIds.includes(m.id));
    return (
      <div className="reactions">
        <p className="reactions-title">家族の反応（一人ずつ）</p>
        {eaters.map((m) => (
          <div key={m.id} className="reaction-row" role="group" aria-label={`${m.nickname}の反応`}>
            <span className="reaction-name">{m.nickname}</span>
            {REACTIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                className="react-btn"
                aria-pressed={current(m.id) === r.id}
                aria-label={`${m.nickname} ${r.mark} ${r.label}`}
                title={r.label}
                onClick={() => onAction({ type: 'react', date: meal.date, memberId: m.id, reaction: r.id })}
              >
                {r.mark}
              </button>
            ))}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="reactions">
      <p className="reactions-title">家族の反応</p>
      <div className="reaction-row" role="group" aria-label="家族の反応">
        {REACTIONS.map((r) => (
          <button
            key={r.id}
            type="button"
            className="react-btn react-btn--wide"
            aria-pressed={current('household') === r.id}
            onClick={() => onAction({ type: 'react', date: meal.date, memberId: 'household', reaction: r.id })}
          >
            <span className="react-mark">{r.mark}</span>
            <span className="react-label">{r.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
