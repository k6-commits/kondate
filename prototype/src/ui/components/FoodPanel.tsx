// 食べた物を選ぶ（1つの食事）。絵を押すだけ。献立の食事・食べない・よくある食べ物から選び、量は茶わんの大きさ3つ。
// はじめて選んだ食事は「いつもの」になり、次の日からは自動で入る（ちがう日だけ直せばよい）。
// はじめから選ばれている食事（献立・いつもの物）は、ほかの食事を選ぶと入れ替わる（外で食べた日に、両方を数えないように）。
// 両方食べた日は、もう一度押して足す。サラダや飲み物は、いつも足す。
import { useState } from 'react';
import type { AppState, Body, Catalog, EatSlot, Eaten, ISODate, Member } from '../../engine';
import { canBeUsual, dinnerOn, findDish, personDay, planFor, quickFoodsFor, recordEaten } from '../../engine';
import { dishArt } from '../art';
import { SLOT_LABEL, kcalText, quickArt } from '../personal';
import { cls } from '../lib';
import { Art, ArtCluster } from './Art';
import { Panel } from './Panel';

const SIZES = [
  { id: 's', label: '少なめ', art: 24 },
  { id: 'm', label: 'ふつう', art: 32 },
  { id: 'l', label: '多め', art: 40 },
] as const;

export function FoodPanel({
  state,
  catalog,
  member,
  slot,
  date,
  hour,
  numbers,
  onSave,
  onClose,
}: {
  state: AppState;
  catalog: Catalog;
  member: Member & { body: Body };
  slot: EatSlot;
  date: ISODate;
  hour: number;
  /** 数字（kcal）を出すか。 */
  numbers: boolean;
  onSave: (next: Body) => void;
  onClose: () => void;
}) {
  const { body } = member;
  const now = personDay(state, catalog, member, date, hour).slots.find((s) => s.slot === slot);
  const [size, setSize] = useState<'s' | 'm' | 'l'>(now?.size ?? 'm');
  /** はじめて選ぶ食事は、いつもの物にする（夕食と、食べる時間に入らない朝は、その日だけ）。 */
  const usual = canBeUsual(body, slot);
  const [always, setAlways] = useState(usual && !body.usual?.[slot]);

  const planned = slot === 'dinner' ? findDish(state, catalog, dinnerOn(state.meals, date)?.dishIds[0] ?? '') : planFor(state.household, catalog, member, slot, date)?.dish;
  const tiles = [
    ...(planned ? [{ id: 'plan', name: '献立', art: dishArt(planned, catalog) }] : []),
    ...quickFoodsFor(catalog, body, slot).map((f) => ({ id: f.id, name: f.name, art: [quickArt(f.id)] })),
  ];

  // 前に選んだ物のうち、いまは選べない物（年齢で変わる物など）は、残さない。
  const [foods, setFoods] = useState<string[] | null>(() => {
    if (!now || now.kind === 'unset' || now.kind === 'off') return null;
    const known = now.foods.filter((id) => tiles.some((t) => t.id === id));
    return now.foods.length > 0 && known.length === 0 ? null : known;
  });

  /** これだけで1食になる物か（サラダ・飲み物・お菓子ではない）。 */
  const isMeal = (id: string) => id === 'plan' || !catalog.quick.get(id)?.side;
  /** 自分で押して選んだのではない食事。その日の記録なら、献立だけを選んであるときの献立。 */
  const [given, setGiven] = useState<string[]>(() => {
    const meals = (foods ?? []).filter(isMeal);
    return now?.own && meals.join() !== 'plan' ? [] : meals;
  });
  const toggle = (id: string) => {
    const mine = given.filter((f) => f !== id);
    setGiven(mine);
    setFoods((cur) => {
      const had = cur ?? [];
      if (!had.includes(id)) return [...(isMeal(id) ? had.filter((f) => !mine.includes(f)) : had), id];
      const rest = had.filter((f) => f !== id);
      // 押しまちがいを取り消したら、はじめの食事に戻す。
      return rest.length > 0 ? rest : mine.length > 0 ? mine : null;
    });
  };
  const eaten: Eaten | null = foods && { foods, ...(size === 'm' || foods.length === 0 ? {} : { size }) };
  const next = eaten && recordEaten(body, slot, date, eaten, always, state.today);
  const kcal = next ? personDay(state, catalog, { ...member, body: next }, date, hour).slots.find((s) => s.slot === slot)?.nutrients.kcal : undefined;

  return (
    <Panel
      title={SLOT_LABEL[slot]}
      onClose={onClose}
      className="pick--food"
      footer={
        <>
          {usual ? (
            <div className="seg" role="group" aria-label="いつ">
              <button type="button" className="seg-btn" aria-pressed={!always} onClick={() => setAlways(false)}>
                {date === state.today ? 'きょう' : 'この日'}
              </button>
              <button type="button" className="seg-btn" aria-pressed={always} onClick={() => setAlways(true)}>
                いつも
              </button>
            </div>
          ) : null}
          {numbers ? (
            <p className="pick-sum num">
              <b>{kcal === undefined ? '−' : kcalText(kcal)}</b> kcal
            </p>
          ) : null}
          <button type="button" className="btn btn--primary pick-go" disabled={!next} onClick={() => next && onSave(next)}>
            決める
          </button>
        </>
      }
    >
      <ul className="food-tiles">
        {tiles.slice(0, planned ? 1 : 0).map(tile)}
        <li>
          <button type="button" className={cls('food-tile', foods?.length === 0 && 'is-on')} aria-pressed={foods?.length === 0} onClick={() => setFoods((cur) => (cur?.length === 0 ? (given.length > 0 ? given : null) : []))}>
            <span className="empty-plate" />
            食べない
          </button>
        </li>
        {tiles.slice(planned ? 1 : 0).map(tile)}
      </ul>
      <div className="sizes" role="group" aria-label="量">
        {SIZES.map((s) => (
          <button key={s.id} type="button" className={cls('size-btn', size === s.id && 'is-on')} aria-label={s.label} aria-pressed={size === s.id} onClick={() => setSize(s.id)}>
            <Art name="rice" size={s.art} />
          </button>
        ))}
      </div>
    </Panel>
  );

  function tile(t: { id: string; name: string; art: string[] }) {
    const on = !!foods?.includes(t.id);
    return (
      <li key={t.id}>
        <button type="button" className={cls('food-tile', on && 'is-on')} aria-pressed={on} onClick={() => toggle(t.id)}>
          {t.art.length > 1 ? <ArtCluster names={t.art} size={46} /> : <Art name={t.art[0]} size={46} />}
          {t.name}
        </button>
      </li>
    );
  }
}
