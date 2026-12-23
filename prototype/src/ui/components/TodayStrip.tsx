// トークの上に留めておく帯：今日の夕食（なければ、次の夕食）と、買い物の日なら今日の買い物。
// 押すと、今週の献立のその日・買い物リストが開く。中身は、いつも今の献立から描く。
import type { AppState, Catalog, ISODate, PlannedMeal } from '../../engine';
import { addDays, findDish, formatJa } from '../../engine';
import { mealArt } from '../art';
import { NO_DINNER_TEXT, leftCount, mealMinutes, nobodyEats } from '../lib';
import { Art, ArtCluster } from './Art';
import { Icon } from './Icon';
import { RakuBadge, StatusBadge, statusBadgeShown } from './MealDetails';
import { NameText } from './NameText';

/** 帯に出す献立：今日の夕食。今日の献立がなければ、次の夕食（どちらもなければ null）。 */
export function stripMeal(state: AppState): PlannedMeal | null {
  let next: PlannedMeal | null = null;
  for (const m of state.meals) if (m.date >= state.today && (!next || m.date < next.date)) next = m;
  return next;
}

/** 帯の見出し：「今日の夕食」「明日の夕食」、それより先は「次の夕食 12/21(月)」。 */
export function stripLabel(today: ISODate, date: ISODate): string {
  if (date === today) return '今日の夕食';
  return date === addDays(today, 1) ? `明日の夕食 ${formatJa(date)}` : `次の夕食 ${formatJa(date)}`;
}

export function TodayStrip({
  state,
  catalog,
  onOpenDay,
  onOpenShopping,
}: {
  state: AppState;
  catalog: Catalog;
  onOpenDay: (date: ISODate) => void;
  onOpenShopping: (date: ISODate) => void;
}) {
  const meal = stripMeal(state);
  const list = state.shopping.find((l) => l.date === state.today);
  const left = list ? leftCount(state, list) : 0;
  if (!meal && left === 0) return null;
  return (
    <div className="today-strip">
      {meal ? <MealStrip state={state} catalog={catalog} meal={meal} onOpen={() => onOpenDay(meal.date)} /> : null}
      {left > 0 ? (
        <button type="button" className="strip-row strip-shop" onClick={() => onOpenShopping(state.today)}>
          <Art name="basket" size={28} />
          <span className="strip-key">今日の買い物</span>
          <strong className="num">のこり{left}品</strong>
          <Icon name="open" size={18} />
        </button>
      ) : null}
    </div>
  );
}

function MealStrip({ state, catalog, meal, onOpen }: { state: AppState; catalog: Catalog; meal: PlannedMeal; onOpen: () => void }) {
  const none = nobodyEats(state, meal);
  const names = none ? [] : meal.dishIds.map((id) => findDish(state, catalog, id)?.name ?? id);
  const minutes = none ? 0 : mealMinutes(state, catalog, meal);
  return (
    <button type="button" className="strip-row strip-meal" onClick={onOpen}>
      <ArtCluster names={mealArt(state, catalog, meal)} size={58} />
      <span className="strip-text">
        <span className="strip-top">
          <span className="strip-key num">{stripLabel(state.today, meal.date)}</span>
          {meal.kind === 'raku' && !none ? <RakuBadge /> : null}
          {meal.status !== 'planned' && statusBadgeShown(state, meal) ? <StatusBadge meal={meal} /> : null}
          {minutes > 0 ? <span className="strip-min num">{minutes}分</span> : null}
        </span>
        <span className="strip-main">{none ? NO_DINNER_TEXT : names[0] ? <NameText name={names[0]} /> : '外食や買ってきたもの'}</span>
        {names.length > 1 ? <span className="strip-sides">{names.slice(1).join('・')}</span> : null}
      </span>
      <Icon name="open" size={18} />
    </button>
  );
}
