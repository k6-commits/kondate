// 世界の料理（国をえらぶ）：食べたい国・国の料理の日の数・買うお店を選んで、献立を組む。
// 選んでいるあいだは何も変えず、［この国で献立を組む］を押したときに、設定を書いて献立を作り直す。
import { useMemo, useState } from 'react';
import type { AppState, Catalog, CountryId, WorldDays, WorldSettings } from '../../engine';
import { DEFAULT_WORLD, WORLD_DAYS, worldOf } from '../../engine';
import { checkSettingsExtras } from '../../engine/settings';
import { dishArt } from '../art';
import { keptDraft, useKeepDraft } from '../drafts';
import { cls } from '../lib';
import { countryChoices, fewDishesNote, shortDishName, worldText } from '../world';
import type { CountryChoice } from '../world';
import { Art, ArtCluster } from './Art';
import { RadioSeg } from './Forms';
import { Icon } from './Icon';
import { NameText } from './NameText';
import { Sheet } from './Sheet';

const SHOPS: readonly { value: WorldSettings['access']; label: string; parts: readonly string[] }[] = [
  { value: 'near', label: '近所のスーパーだけ', parts: ['近所の', 'スーパーだけ'] },
  { value: 'large', label: '大きめの店も', parts: ['大きめの', '店も'] },
];

/** 選びかけの形を確かめる（設定の「世界の料理」と同じ形）。 */
const isWorldPick = (v: unknown): v is WorldSettings => v !== undefined && checkSettingsExtras({ world: v }) === null;

/** 「大きめの店も」にすると増える料理の言い方（名前は3つまで）。 */
function moreText(choices: readonly CountryChoice[]): string {
  const more = choices.flatMap((c) => c.large.filter((d) => !c.near.some((n) => n.id === d.id)));
  if (more.length === 0) return '今の家族に合う料理は、近所のスーパーだけのときと同じです。';
  const names = more.slice(0, 3).map((d) => shortDishName(d.name)).join('・');
  return `${names}${more.length > 3 ? 'など' : ''}、${more.length}品がふえます。大きめの店で買う材料を使います。`;
}

export function WorldSheet({
  state,
  catalog,
  onApply,
  onStop,
  onOpenPassport,
  onBack,
}: {
  state: AppState;
  catalog: Catalog;
  onApply: (world: WorldSettings) => void;
  /** 世界の料理をやめる（国の料理の日を入れない、前の決め方に戻す）。 */
  onStop: () => void;
  onOpenPassport: () => void;
  onBack: () => void;
}) {
  const settings = state.household.settings;
  const [first] = useState(() => keptDraft('world', isWorldPick) ?? worldOf(settings) ?? DEFAULT_WORLD);
  const [countries, setCountries] = useState<CountryId[]>(() => [...first.countries]);
  const [days, setDays] = useState<WorldDays>(first.days);
  const [access, setAccess] = useState<WorldSettings['access']>(first.access);
  useKeepDraft('world', useMemo((): WorldSettings => ({ countries, days, access }), [countries, days, access]));
  // 選んでいるあいだ、家族は変わらない（国の札の数え直しは、開いたときと、記録が変わったときだけ）。
  const choices = useMemo(() => countryChoices(state, catalog), [state, catalog]);
  const counts = choices.map((c) => ({ country: c.country, count: c[access].length }));
  // 「大きめの店も」から戻して、合う料理がなくなった国は、選んでいないことにする。
  const picked = countries.filter((c) => (counts.find((x) => x.country === c)?.count ?? 0) > 0);
  const toggle = (c: CountryId) => setCountries((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  const none = counts.every((c) => c.count === 0);
  const few = fewDishesNote(counts, picked, days, settings);
  const current = worldText(settings);

  return (
    <Sheet
      id="world"
      title="世界の料理"
      onBack={onBack}
      footer={
        <button
          type="button"
          className="btn btn--primary btn--big"
          disabled={none}
          onClick={() => onApply({ countries: choices.map((c) => c.country).filter((c) => picked.includes(c)), days, access })}
        >
          {picked.length > 0 ? 'この国で献立を組む' : 'おまかせで献立を組む'}
        </button>
      }
    >
      <section aria-labelledby="world-where">
        <h3 className="ask" id="world-where">
          どこの国にしますか
        </h3>
        <p className="hint">いくつ選んでもかまいません</p>
        <ul className="lands">
          {choices.map((c) => {
            const count = c[access].length;
            const on = picked.includes(c.country);
            return (
              <li key={c.country}>
                <button type="button" className={cls('land', on && 'is-on')} aria-pressed={on} disabled={count === 0} onClick={() => toggle(c.country)}>
                  <ArtCluster names={c.dish ? dishArt(c.dish, catalog) : []} size={54} />
                  <span className="land-text">
                    <span className="land-name">{c.label}</span>
                    {count === 0 ? (
                      <span className="land-note">家族に合う料理がありません</span>
                    ) : (
                      <>
                        {c.dish ? (
                          <span className="land-note">
                            <NameText name={shortDishName(c.dish.name)} />
                          </span>
                        ) : null}
                        <span className="land-note num">{count > 1 ? `など${count}品` : '1品だけ'}</span>
                      </>
                    )}
                  </span>
                  {on ? <Tick /> : null}
                </button>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              className={cls('land', picked.length === 0 && 'is-on')}
              aria-pressed={picked.length === 0}
              onClick={() => setCountries([])}
            >
              <span className="land-solo">
                <Art name="talk" size={46} />
              </span>
              <span className="land-text">
                <span className="land-name">おまかせ</span>
                <span className="land-note">きめとくが選ぶ</span>
              </span>
              {picked.length === 0 ? <Tick /> : null}
            </button>
          </li>
        </ul>
      </section>

      <section className="world-field" aria-labelledby="world-days">
        <h3 className="ask ask--small" id="world-days">
          どのくらい出しますか
        </h3>
        <RadioSeg
          name="world-days"
          labelledBy="world-days"
          options={WORLD_DAYS.map((d) => ({ value: d.days, label: d.label }))}
          value={days}
          onChange={setDays}
        />
        <p className="hint" aria-live="polite">
          {WORLD_DAYS.find((d) => d.days === days)?.note}。{few}
        </p>
      </section>

      <section className="world-field" aria-labelledby="world-shop">
        <h3 className="ask ask--small" id="world-shop">
          材料は、どこで買いますか
        </h3>
        <RadioSeg name="world-shop" labelledBy="world-shop" options={SHOPS} value={access} onChange={setAccess} />
        <p className="hint" aria-live="polite">
          {access === 'near' ? '近所のスーパーで買える材料の料理だけを選びます。' : moreText(choices)}
        </p>
      </section>

      <p className="hint">
        これからの献立と買い物リストを作り直します。自分で替えた日は、そのままです。
      </p>

      <button type="button" className="link-row" onClick={onOpenPassport}>
        <Art name="notebook" size={40} />
        <span className="link-text">
          <span className="link-name">料理パスポート</span>
          <span className="link-note">作った国に、スタンプがたまります</span>
        </span>
        <Icon name="open" size={18} />
      </button>

      {current ? (
        <div className="world-now">
          <p>
            <span className="world-now-key">今の選び方</span>
            {current}
          </p>
          <button type="button" className="text-btn" onClick={onStop}>
            世界の料理をやめる
          </button>
        </div>
      ) : null}
    </Sheet>
  );
}

/** 選んだ札の、右上のしるし。 */
function Tick() {
  return (
    <span className="tick">
      <Icon name="check" size={15} />
    </span>
  );
}
