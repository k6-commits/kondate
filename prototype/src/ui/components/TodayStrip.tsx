// トークの上に留めておく帯：今日の夕食（なければ、次の夕食）、家族1人ずつの輪とごはんの量、買い物の日なら今日の買い物。
// 押すと、今週の献立のその日・買い物リストが開く。右の［作り方］は、その日の料理モードを開く。中身は、いつも今の献立から描く。
import type { AppState, Catalog, ISODate, PlannedMeal } from '../../engine';
import { addDays, findDish, formatJa, hasPersonal } from '../../engine';
import { mealArt } from '../art';
import { NO_DINNER_TEXT, cls, hasRecipe, leftCount, mealMinutes, nobodyEats, stripMeal } from '../lib';
import { Art, ArtCluster } from './Art';
import { Icon } from './Icon';
import { RakuBadge, StatusBadge, statusBadgeShown } from './MealDetails';
import { NameText } from './NameText';
import { PeopleRow } from './PeopleRow';

/** 帯の見出し：「今日の夕食」「明日の夕食」、それより先は「次の夕食 12/21(月)」。 */
export function stripLabel(today: ISODate, date: ISODate): string {
  if (date === today) return '今日の夕食';
  return date === addDays(today, 1) ? `明日の夕食 ${formatJa(date)}` : `次の夕食 ${formatJa(date)}`;
}

export function TodayStrip({
  state,
  catalog,
  hour,
  onOpenDay,
  onOpenShopping,
  onCook,
  onPerson,
  onPlate,
}: {
  state: AppState;
  catalog: Catalog;
  /** いまの日本の時刻（0〜24。家族の輪に使う）。 */
  hour: number;
  onOpenDay: (date: ISODate) => void;
  onOpenShopping: (date: ISODate) => void;
  onCook: (date: ISODate) => void;
  onPerson: (id: string) => void;
  onPlate: () => void;
}) {
  const meal = stripMeal(state);
  const list = state.shopping.find((l) => l.date === state.today);
  const left = list ? leftCount(state, list) : 0;
  if (!meal && left === 0 && !hasPersonal(state.household)) return null;
  return (
    <div className="today-strip">
      {meal ? (
        <MealStrip state={state} catalog={catalog} meal={meal} onOpen={() => onOpenDay(meal.date)} onCook={() => onCook(meal.date)} />
      ) : null}
      <PeopleRow state={state} catalog={catalog} meal={meal} hour={hour} onPerson={onPerson} onPlate={onPlate} />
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

function MealStrip({
  state,
  catalog,
  meal,
  onOpen,
  onCook,
}: {
  state: AppState;
  catalog: Catalog;
  meal: PlannedMeal;
  onOpen: () => void;
  onCook: () => void;
}) {
  const none = nobodyEats(state, meal);
  // 作った・作らなかった日は、もう作らないので出さない。
  const canCook = (meal.status === 'planned' || meal.status === 'unconfirmed') && hasRecipe(state, catalog, meal);
  const names = none ? [] : meal.dishIds.map((id) => findDish(state, catalog, id)?.name ?? id);
  const minutes = none ? 0 : mealMinutes(state, catalog, meal);
  const row = (
    <button type="button" className="strip-row strip-meal" onClick={onOpen}>
      <ArtCluster names={mealArt(state, catalog, meal)} size={58} />
      <span className="strip-text">
        <span className="strip-top">
          <span className="strip-key num">{stripLabel(state.today, meal.date)}</span>
          {meal.kind === 'raku' && !none ? <RakuBadge /> : null}
          {meal.status !== 'planned' && statusBadgeShown(state, meal) ? <StatusBadge meal={meal} /> : null}
          {minutes > 0 ? <span className="strip-min num">{minutes}分</span> : null}
        </span>
        <span className="strip-main">
          <NameText name={none ? NO_DINNER_TEXT : names[0] || '外食や買ってきたもの'} />
        </span>
        {names.length > 1 ? <span className="strip-sides">{names.slice(1).join('・')}</span> : null}
      </span>
      <Icon name="open" size={18} />
    </button>
  );
  return (
    <div className={cls('strip-line', canCook && 'has-cook')}>
      {row}
      {canCook ? (
        <button type="button" className="strip-cook" onClick={onCook}>
          <Art name="pot" size={30} />
          作り方
        </button>
      ) : null}
    </div>
  );
}
