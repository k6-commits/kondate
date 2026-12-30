// トークの帯の「家族の列」：1人ずつの今日の輪と、次の夕食のごはんの量。押すと、その人の画面が開く。はじめの茶わんは、盛りつけ。
import { useMemo } from 'react';
import type { AppState, Catalog, PlannedMeal } from '../../engine';
import { isPersonal, platingOn } from '../../engine';
import { ASK_NOTE, peopleOf } from '../personal';
import { cls } from '../lib';
import { Art } from './Art';
import { Who } from './Who';

export function PeopleRow({
  state,
  catalog,
  meal,
  hour,
  onPerson,
  onPlate,
}: {
  state: AppState;
  catalog: Catalog;
  meal: PlannedMeal | null;
  hour: number;
  onPerson: (id: string) => void;
  onPlate: () => void;
}) {
  const people = useMemo(() => peopleOf(state, catalog, hour), [state, catalog, hour]);
  const plating = useMemo(() => (meal ? platingOn(state, catalog, meal) : null), [state, catalog, meal]);
  if (people.length === 0 || (!plating && !people.some((p) => isPersonal(p.member)))) return null;
  const bowls = !!plating && plating.rice > 0;
  return (
    <div className="strip-people">
      {plating ? (
        <button type="button" className="people-plate" aria-label={bowls ? `盛りつけ、ごはん${plating.go}合` : '盛りつけ'} onClick={onPlate}>
          <Art name={bowls ? 'rice' : 'dinner'} size={34} />
          {bowls ? <span className="num">{plating.go}合</span> : null}
        </button>
      ) : null}
      {people.map(({ member, mark, ring, ask }) => {
        const plate = plating?.plates.find((p) => p.member.id === member.id);
        const g = bowls ? (plate ? `${plate.rice}g` : '−') : '';
        const about = ring === 'empty' ? '体に合わせる' : `きょう${Math.round(ring.eaten * 100)}%${ask ? `、${ASK_NOTE}` : ''}`;
        return (
          <button
            key={member.id}
            type="button"
            className={cls('people-one', !!plating && !plate && 'is-out')}
            aria-label={`${member.nickname}、${plating && !plate ? '夕食なし' : g ? `ごはん${g}` : ''}${g || (plating && !plate) ? '、' : ''}${about}`}
            onClick={() => onPerson(member.id)}
          >
            <Who mark={mark} ring={ring} dot={!!ask} size={36} />
            {g ? <span className="num">{g}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
