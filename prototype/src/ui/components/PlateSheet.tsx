// 盛りつけ：フライパンの料理の分け方と、1人ずつのごはんの量。夕食の画面（トークの帯・本人の画面）と、料理モードの最後に出す。
import type { CSSProperties } from 'react';
import type { AppState, Catalog, PlannedMeal, Plating } from '../../engine';
import { findDish, platingOn } from '../../engine';
import { dishArt } from '../art';
import { pointAt, wedgePath } from '../arc';
import { marksOf } from '../personal';
import { stripMeal } from '../lib';
import { Art, ArtCluster } from './Art';
import { Sheet } from './Sheet';
import { Who } from './Who';

const MID = 130;

/** 分け方の絵。1人ずつの、料理の割合と、ごはんの g。 */
export function PlateView({ state, catalog, meal, plating }: { state: AppState; catalog: Catalog; meal: PlannedMeal; plating: Plating }) {
  const marks = marksOf(state.household.members);
  const main = findDish(state, catalog, meal.dishIds[0] ?? '');
  const most = Math.max(...plating.plates.map((p) => p.rice ?? 0));
  let from = 0;
  const parts = plating.plates.map((p) => {
    const at = from;
    from += p.share * 360;
    return { ...p, at, to: from, mark: marks.get(p.member.id) };
  });
  return (
    <div className="plate-view">
      <div className="pan">
        <svg viewBox="0 0 330 260" role="img" aria-label={parts.map((p) => `${p.member.nickname} ${Math.round(p.share * 100)}%`).join('、')}>
          <rect className="pan-iron" x="232" y="116" width="94" height="28" rx="14" />
          <circle className="pan-iron" cx={MID} cy={MID} r="118" />
          <circle className="pan-in" cx={MID} cy={MID} r="105" />
          {parts.map((p) => {
            const [x, y] = pointAt(MID, MID, 72, (p.at + p.to) / 2);
            return (
              <g key={p.member.id} style={{ color: p.mark?.color }}>
                {parts.length === 1 ? <circle className="pan-part" cx={MID} cy={MID} r="100" /> : <path className="pan-part" d={wedgePath(MID, MID, 100, p.at, p.to)} />}
                <circle className="pan-who" cx={x.toFixed(1)} cy={y.toFixed(1)} r="17" />
                <text className="pan-name" x={x.toFixed(1)} y={(y + 5.5).toFixed(1)} textAnchor="middle" data-long={(p.mark?.initial.length ?? 0) > 1 ? '' : undefined}>
                  {p.mark?.initial}
                </text>
              </g>
            );
          })}
        </svg>
        {main ? <ArtCluster names={dishArt(main, catalog)} size={64} className="pan-dish" /> : null}
      </div>
      <ul className="bowls" style={{ '--cols': parts.length > 4 ? 3 : parts.length } as CSSProperties}>
        {parts.map((p) => (
          <li key={p.member.id}>
            {plating.rice > 0 ? (
              <span className="bowl-art">
                <Art name="rice" size={Math.round(34 + 40 * Math.sqrt((p.rice ?? 0) / Math.max(1, most)))} />
              </span>
            ) : null}
            <span className="bowl-g num">
              <b>{plating.rice > 0 ? (p.rice ?? 0) : p.portion.toFixed(1)}</b>
              {plating.rice > 0 ? 'g' : '人前'}
            </span>
            {p.mark ? <Who mark={p.mark} size={32} /> : null}
            <span className="sr-only">{p.member.nickname}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PlateSheet({ state, catalog, onBack }: { state: AppState; catalog: Catalog; onBack: () => void }) {
  const meal = stripMeal(state);
  const plating = meal ? platingOn(state, catalog, meal) : null;
  return (
    <Sheet id="plate" title="盛りつけ" onBack={onBack}>
      {meal && plating ? (
        <>
          <PlateView state={state} catalog={catalog} meal={meal} plating={plating} />
          {plating.go > 0 ? (
            <p className="go num">
              <Art name="rice" size={44} />
              <b>{plating.go}</b>合
            </p>
          ) : null}
        </>
      ) : (
        <p className="empty">夕食の献立がありません</p>
      )}
    </Sheet>
  );
}
