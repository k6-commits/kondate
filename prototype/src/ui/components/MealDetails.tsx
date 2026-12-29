// 1日の献立の中身（トークのカードと「今週の献立」で共通）。すべて今の state から描く。
import type { AppState, Catalog, PlannedMeal } from '../../engine';
import { findDish, mealSwapSentences } from '../../engine';
import { dishArt, mealArt } from '../art';
import {
  NO_DINNER_TEXT,
  STATUS_LABEL,
  absentNames,
  cls,
  dishNames,
  dishRoleLabel,
  eatersOf,
  hasRecipe,
  mealMinutes,
  nobodyEats,
} from '../lib';
import { Art, ArtCluster } from './Art';
import { Icon } from './Icon';
import { MealNames, NameText } from './NameText';

/**
 * 見出しに献立の状態の印（予定・未確認・作った など）を出すか。家で食べる人がいない日は出さない（中身の「夕食なし」で分かる）。
 * 記録（作った・作らなかった）があっても出さない：みんな外で食べる日は、献立の日に数えない（週の振り返りにも入れない）。
 * エンジンのカードの文（renderCardText）と週の行（LINE）も、この日は状態を付けない。
 */
export function statusBadgeShown(state: AppState, meal: PlannedMeal): boolean {
  return !nobodyEats(state, meal);
}

export function StatusBadge({ meal }: { meal: PlannedMeal }) {
  return <span className={cls('badge', `badge--${meal.status}`)}>{STATUS_LABEL[meal.status] ?? meal.status}</span>;
}

export function RakuBadge() {
  return <span className="badge badge--raku">ラク日</span>;
}

/** 注意（色だけでなく「注意」の文字とアイコンで示す）。 */
export function Warnings({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div className="warn" role="note">
      <span className="warn-label">
        <Icon name="alert" size={16} />
        注意
      </span>
      <ul className="warn-lines">
        {lines.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  );
}

export function MealDetails({
  state,
  catalog,
  meal,
  onCook,
}: {
  state: AppState;
  catalog: Catalog;
  meal: PlannedMeal;
  /** ［作り方を見る］（作り方のない日と、作らなかった日には出さない）。 */
  onCook?: () => void;
}) {
  if (nobodyEats(state, meal)) {
    // みんな外で食べる日：量・作り方・理由・注意は出さない。だれかが食べることになったら戻る献立を、小さく添える。
    return (
      <div className="meal">
        <div className="meal-top">
          <ArtCluster names={mealArt(state, catalog, meal)} size={72} />
          <div className="meal-main">
            <p className="meal-empty">
              <NameText name={NO_DINNER_TEXT} />
            </p>
            {meal.dishIds.length > 0 ? (
              <p className="meal-was">
                <span className="meal-was-key">もとの献立</span>
                <MealNames names={dishNames(state, catalog, meal.dishIds)} />
              </p>
            ) : null}
          </div>
        </div>
      </div>
    );
  }
  const minutes = mealMinutes(state, catalog, meal);
  const absent = absentNames(state, meal);
  const swapped = mealSwapSentences(catalog, meal).join('');
  return (
    <div className="meal">
      <div className="meal-top">
        <ArtCluster names={mealArt(state, catalog, meal)} size={88} />
        <div className="meal-main">
          {meal.dishIds.length === 0 ? (
            <p className="meal-empty">外食や買ってきたものでどうでしょう。</p>
          ) : (
            <ul className="dish-list">
              {meal.dishIds.map((id, i) => {
                const dish = findDish(state, catalog, id);
                return (
                  <li key={`${id}-${i}`} className={cls('dish-row', i === 0 && 'dish-row--main')}>
                    <span className="sr-only">{dishRoleLabel(meal, i, dish)}：</span>
                    {i > 0 && dish ? <Art name={dishArt(dish, catalog)[0] ?? null} size={26} /> : null}
                    <span className="dish-name">
                      <NameText name={dish?.name ?? id} />
                      {meal.newDishIds.includes(id) ? <span className="badge badge--new">新しい料理</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="meal-meta">
            {minutes > 0 ? <span className="num">{minutes}分</span> : null}
            {/* 1人ずつの量は、盛りつけの絵で見せる（大人換算の数は、画面には出さない）。 */}
            <span className="num">{eatersOf(state, meal).length}人分</span>
            {absent.length > 0 ? <span>{absent.join('・')}はいません</span> : null}
          </p>
        </div>
      </div>
      {onCook && meal.status !== 'skipped' && hasRecipe(state, catalog, meal) ? (
        <button type="button" className="cook-open" onClick={onCook}>
          <Art name="pot" size={34} />
          作り方を見る
          <Icon name="open" size={18} />
        </button>
      ) : null}
      <Warnings lines={meal.warnings} />
      {meal.reasons.length > 0 ? (
        <p className="meal-line">
          <span className="meal-key">理由</span>
          <span>{meal.reasons.join('／')}</span>
        </p>
      ) : null}
      {swapped ? (
        <p className="meal-line">
          <span className="meal-key">材料</span>
          <span>{swapped}</span>
        </p>
      ) : null}
      {meal.notes.length > 0 ? (
        <ul className="memo-lines">
          {meal.notes.map((n, i) => (
            <li key={i} className="meal-line">
              <span className="meal-key">メモ</span>
              <span>{n}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
