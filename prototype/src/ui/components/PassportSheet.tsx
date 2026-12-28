// 料理パスポート：国の料理を作ると、その国にスタンプがたまる。中身は、いつも作った記録から数える（engine/passport.ts）。
// 下の札で、次の国の料理をすすめ、そのまま献立に入れられる。
import type { CSSProperties } from 'react';
import type { AppState, Catalog, CountryId, Dish, ISODate } from '../../engine';
import { ACCESS_LABEL, COUNTRIES, COUNTRY_LABEL, SERVING_WEIGHT, dishAccess, findDish, formatJa, nextStamp, passportOf, planDishDate } from '../../engine';
import type { PassportStamp } from '../../engine';
import { dishArt, ingredientArt } from '../art';
import { cls } from '../lib';
import { COUNTRY_FACE, STAMP_TILT, shortDishName, stampDate } from '../world';
import { Art, ArtCluster } from './Art';
import { Icon } from './Icon';
import { NameText } from './NameText';
import { Sheet } from './Sheet';

export function PassportSheet({
  state,
  catalog,
  justNow = [],
  onPlan,
  onOpenDay,
  onOpenRecipe,
  onOpenWorld,
  onBack,
}: {
  state: AppState;
  catalog: Catalog;
  /** たった今スタンプを押した国（開いたときに、押す動きを付ける）。 */
  justNow?: readonly CountryId[];
  /** すすめた料理を、献立に入れる。 */
  onPlan: (dishId: string, date: ISODate) => void;
  onOpenDay: (date: ISODate) => void;
  /** 献立に入れる前に、作り方を見る。 */
  onOpenRecipe: (dishId: string) => void;
  onOpenWorld: () => void;
  onBack: () => void;
}) {
  const { stamps, missing } = passportOf(state, catalog);
  const next = nextStamp(state, catalog);
  const planDate = next && !next.date ? planDishDate(state, catalog, next.dish.id) : null;
  const all = COUNTRIES.length;
  const done = stamps.length;

  return (
    <Sheet
      id="passport"
      title="料理パスポート"
      onBack={onBack}
      footer={
        next?.date ? (
          <button type="button" className="btn btn--primary btn--big" onClick={() => onOpenDay(next.date!)}>
            {formatJa(next.date)}の献立を見る
          </button>
        ) : next && planDate ? (
          <button type="button" className="btn btn--primary btn--big" onClick={() => onPlan(next.dish.id, planDate)}>
            {formatJa(planDate)}の献立に入れる
          </button>
        ) : null
      }
    >
      <div className="pass-sum">
        <p className="pass-count">
          {done > 0 ? (
            <>
              <strong className="num">{done}</strong>か国 めぐりました
            </>
          ) : (
            '世界一周を、はじめましょう'
          )}
        </p>
        <span className="pass-bar" aria-hidden="true">
          <span style={{ width: `${Math.round((done / all) * 100)}%` }} />
        </span>
        <p className="pass-rest num">
          {done === 0
            ? '国の料理を作ると、スタンプがたまります'
            : missing.length > 0
              ? `あと${missing.length}か国で、世界一周`
              : '世界一周しました'}
        </p>
      </div>

      <ul className="stamps" aria-label="国のスタンプ">
        {COUNTRIES.map((country) => (
          <Stamp
            key={country}
            state={state}
            catalog={catalog}
            country={country}
            stamp={stamps.find((s) => s.country === country) ?? null}
            fresh={justNow.includes(country)}
          />
        ))}
      </ul>

      {next ? (
        <section className="next-land" aria-labelledby="next-land-title">
          <h3 className="next-land-title" id="next-land-title">
            {next.date ? (
              <>
                <span className="num">{formatJa(next.date)}</span>は <strong>{COUNTRY_LABEL[next.country]}</strong> の料理です
              </>
            ) : (
              <>
                つぎは <strong>{COUNTRY_LABEL[next.country]}</strong> はどうですか
              </>
            )}
          </h3>
          <NextDish state={state} catalog={catalog} dish={next.dish} />
          {!next.date && !planDate ? (
            <p className="hint">今の献立には、入れられる日がありません。次の週の献立ができたら、入れられます。</p>
          ) : null}
          {!next.date ? (
            <button type="button" className="text-btn" onClick={() => onOpenRecipe(next.dish.id)}>
              作り方を見る
              <Icon name="next" size={16} />
            </button>
          ) : null}
        </section>
      ) : (
        <p className="hint">今の家族に合う国の料理が、見つかりませんでした。</p>
      )}

      {stamps.length > 0 ? (
        <section aria-labelledby="pass-log-title">
          <h3 className="ask ask--small" id="pass-log-title">
            作った国の料理
          </h3>
          <ul className="pass-log">
            {stamps.map((s) => (
              <li key={s.country}>
                <span className="pass-log-country">{COUNTRY_LABEL[s.country]}</span>
                <span className="pass-log-dishes">
                  <NameText name={s.dishIds.map((id) => findDish(state, catalog, id)?.name ?? id).join('・')} />
                </span>
                <span className="pass-log-count num">{s.count}回</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <button type="button" className="link-row" onClick={onOpenWorld}>
        <Art name="calendar" size={40} />
        <span className="link-text">
          <span className="link-name">世界の料理</span>
          <span className="link-note">国をえらんで、献立を組みます</span>
        </span>
        <Icon name="open" size={18} />
      </button>
    </Sheet>
  );
}

/** スタンプ1つ。押した国は、はじめて作った料理の絵と日付。まだの国は、その国の代表の料理を灰色で。 */
function Stamp({
  state,
  catalog,
  country,
  stamp,
  fresh,
}: {
  state: AppState;
  catalog: Catalog;
  country: CountryId;
  stamp: PassportStamp | null;
  fresh: boolean;
}) {
  const dish = (stamp ? findDish(state, catalog, stamp.dishIds[0]) : null) ?? catalog.dishById.get(COUNTRY_FACE[country]);
  return (
    <li className={cls('stamp', stamp && 'is-done', fresh && stamp && 'is-fresh')} data-country={country}>
      <span className="stamp-ring" style={stamp ? ({ '--tilt': `${STAMP_TILT[country]}deg` } as CSSProperties) : undefined}>
        <ArtCluster names={dish ? dishArt(dish, catalog) : []} size={50} />
        {stamp ? (
          <span className="stamp-date num" aria-hidden="true">
            {stampDate(stamp.first)}
          </span>
        ) : null}
      </span>
      <span className="stamp-name">{COUNTRY_LABEL[country]}</span>
      <span className="sr-only">{stamp ? `${stampDate(stamp.first)}にスタンプを押しました` : 'スタンプはまだありません'}</span>
    </li>
  );
}

/** すすめる料理：絵・名前・時間・辛さ・買いにくい材料。 */
function NextDish({ state, catalog, dish }: { state: AppState; catalog: Catalog; dish: Dish }) {
  const kids = state.household.members.some((m) => (m.ageBand === 'child' || m.ageBand === 'preschool') && SERVING_WEIGHT[m.ageBand] > 0);
  const access = dishAccess(state.household, catalog, dish);
  const hard = dish.ingredients.map((x) => catalog.ingredientById.get(x.ingredientId)).filter((i) => i?.access !== undefined && i.access !== 'near');
  return (
    <div className="next-dish">
      <ArtCluster names={dishArt(dish, catalog)} size={64} />
      <div className="next-dish-text">
        <p className="next-dish-name">
          <NameText name={dish.name} />
        </p>
        <p className="next-dish-meta">
          <span className="num">{dish.minutes}分</span>
          {dish.spicy ? <span>辛い料理</span> : null}
        </p>
        {dish.spicy && kids ? <p className="next-dish-meta">子どもの分は、先に取り分けます</p> : null}
        {access !== 'near' ? (
          <p className="next-dish-hard">
            {hard.slice(0, 3).map((i) => (
              <Art key={i!.id} name={ingredientArt(i!.id)} size={22} />
            ))}
            {hard.map((i) => shortDishName(i!.name)).join('・')}は、{ACCESS_LABEL[access]}で買います
          </p>
        ) : null}
      </div>
    </div>
  );
}
