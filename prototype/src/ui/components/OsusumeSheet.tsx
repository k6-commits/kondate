// 「今週のおすすめ」の3つの画面：希望を選ぶ → 3枚のカードから1枚選ぶ → 1週間の中身を見て、気に入らない日だけ替えて、決める。
// 動きは useOsusume.ts、言い方は osusume.ts。決めるまで、家族の設定も献立も変えない。
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { AppState, Catalog, CountryId, ISODate, OsusumePlan, PlannedMeal } from '../../engine';
import {
  ASK_EXAMPLES,
  WEEKDAY_JA,
  findDish,
  formatJa,
  osusumeKeptDates,
  osusumeOptions,
  osusumeStoreCost,
  osusumeWeeks,
  swapOsusumeDay,
  useUpChoices,
  weekCost,
  weekdayOf,
  worldOf,
  yenText,
} from '../../engine';
import { dishArt, ingredientArt, mealArt } from '../art';
import { useDraftText } from '../drafts';
import { NO_DINNER_TEXT, cls, mealMinutes, nobodyEats, plainYen } from '../lib';
import {
  SAVED_NOTE,
  askExamples,
  cautionDays,
  cheapestMiss,
  costNote,
  dayFact,
  daysText,
  extrasIn,
  leadText,
  mainNameOf,
  mdText,
  planMissText,
  safetyText,
  sourceText,
  wishChips,
  wishDays,
  yenDiffText,
} from '../osusume';
import type { OsusumeStep } from '../osusume';
import type { OsusumeDesk, OsusumeDraft, OsusumeTools } from '../useOsusume';
import { countryChoices, shortDishName } from '../world';
import { Art, ArtCluster } from './Art';
import { Breaks } from './Breaks';
import { RadioSeg, WeekdayPicker } from './Forms';
import { Icon, Tick } from './Icon';
import { RakuBadge, Warnings } from './MealDetails';
import { NameText } from './NameText';
import { BudgetPicker, COOK_TIME_OPTIONS, CostMeter, PRICE_SHORT_NOTE, cookTimeDetail, extrasLabelOf } from './SettingsFields';
import { Sheet, toSheetTop } from './Sheet';

interface OsusumeProps {
  state: AppState;
  catalog: Catalog;
  tools: OsusumeTools;
  /** 希望の画面・カードの画面・1週間の画面を開く。 */
  onOpen: (step: OsusumeStep) => void;
  /** 選んでいる案に決める。 */
  onDecide: () => void;
  onBack: () => void;
}

export function OsusumeSheet({ step, ...props }: OsusumeProps & { step: OsusumeStep }) {
  if (step === 'wish') return <WishStep {...props} />;
  const { desk, draft, busy } = props.tools;
  if (step === 'cards' || busy?.kind === 'plans') return <CardsStep {...props} />;
  // 案がないときは、App が前の画面に戻す（描き直すまでのあいだは、空の画面）。
  if (!desk || !draft) return <Sheet id="osusume-week" title="1週間の案" onBack={props.onBack}>{null}</Sheet>;
  return <WeekStep {...props} desk={desk} draft={draft} />;
}

// ---------------------------------------------------------------------------
// 1. 希望を選ぶ
// ---------------------------------------------------------------------------

/** はじめに見せる「使い切りたい物」の数（ほかは、押すと出る）。 */
const USE_UP_FIRST = 8;

function WishStep({ state, catalog, tools, onOpen, onBack }: OsusumeProps) {
  const { wish, edit } = tools;
  const { settings } = state.household;
  const weeks = useMemo(() => osusumeWeeks(state, wish.weekdays), [state, wish.weekdays]);
  const { open, kept } = useMemo(() => wishDays(state, catalog, wish), [state, catalog, wish.weekStart, wish.weekdays, wish.keepMine]);
  const access = worldOf(settings)?.access ?? 'near';
  const lands = useMemo(() => countryChoices(state, catalog), [state, catalog]);
  const foods = useMemo(() => useUpChoices(state, catalog, wish), [state, catalog, wish.weekStart, wish.weekdays]);
  const [allFoods, setAllFoods] = useState(false);
  const shownFoods = foods.filter((x, i) => allFoods || i < USE_UP_FIRST || wish.useUp.includes(x.id));
  const toggle = <T,>(list: readonly T[], x: T): T[] => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const land = (c: CountryId) => edit({ countries: toggle(wish.countries, c) });

  return (
    <Sheet
      id="osusume"
      title="今週のおすすめ"
      onBack={onBack}
      footer={
        <>
          <p className="os-by">
            {tools.byAi ? 'AI が選びます。アレルギーと食費は、アプリが確かめます。' : 'アプリの計算で選びます（電波がなくても動きます）。'}
          </p>
          <button
            type="button"
            className="btn btn--primary btn--big"
            disabled={open.length === 0}
            onClick={() => {
              tools.make();
              onOpen('cards');
            }}
          >
            3つの案を見る
          </button>
        </>
      }
    >
      {tools.notice ? (
        <p className="os-notice" role="status">
          <Icon name="alert" size={17} />
          {tools.notice}
        </p>
      ) : (
        <p className="hint">{leadText(state)}</p>
      )}

      <section className="world-field" aria-labelledby="os-week">
        <h3 className="ask ask--small" id="os-week">
          いつの夕食を決めますか
        </h3>
        <RadioSeg
          name="os-week"
          labelledBy="os-week"
          even
          options={weeks.map((w) => {
            const which = w.which === 'this' ? '今週' : '来週';
            const label = w.dates.length > 0 ? `${which} ${mdText(w.dates[0])}〜` : `${which}（残りなし）`;
            return { value: w.weekStart, label, disabled: w.dates.length === 0 };
          })}
          value={wish.weekStart}
          onChange={(weekStart) => edit({ weekStart })}
        />
        <WeekdayPicker label="夕食を作る曜日" value={wish.weekdays} onChange={(weekdays) => edit({ weekdays })} />
        <p className="hint" aria-live="polite">
          {open.length > 0
            ? `${daysText(open)}を決めます。`
            : kept.length > 0
              ? 'この週は、ぜんぶ自分で決めてあります。選び直すときは、下の「そのまま残す」を外してください。'
              : 'この週には、もう決める日がありません。ほかの週か曜日を選んでください。'}
        </p>
        {kept.length > 0 ? (
          <label className="toggle-row">
            <input type="checkbox" checked={wish.keepMine} onChange={(e) => edit({ keepMine: e.target.checked })} />
            <span>
              <span className="radio-title">自分で決めた日は、そのまま残す</span>
              <span className="field-note">{kept.map((d) => keptLine(state, catalog, d)).join('、')}</span>
            </span>
          </label>
        ) : null}
      </section>

      <section className="world-field" aria-labelledby="os-budget">
        <h3 className="ask ask--small" id="os-budget">
          1週間の食費は、いくらまで
        </h3>
        <BudgetPicker idPrefix="osusume" labelledBy="os-budget" value={wish.budget} onChange={(budget) => edit({ budget })} live />
        <p className="hint">{PRICE_SHORT_NOTE}</p>
      </section>

      <section className="world-field" aria-labelledby="os-land">
        <h3 className="ask ask--small" id="os-land">
          食べたい国
        </h3>
        <ul className="os-tiles" aria-label="食べたい国（いくつ選んでもかまいません）">
          <Tile on={wish.countries.length === 0} name="おまかせ" art={<Art name="talk" size={42} />} onPick={() => edit({ countries: [] })} />
          {lands.map((c) => {
            const none = c[access].length === 0;
            return (
              <Tile
                key={c.country}
                on={wish.countries.includes(c.country)}
                name={c.label}
                note={none ? '合う料理なし' : undefined}
                disabled={none && !wish.countries.includes(c.country)}
                art={<ArtCluster names={c.dish ? dishArt(c.dish, catalog) : []} size={46} />}
                onPick={() => land(c.country)}
              />
            );
          })}
        </ul>
      </section>

      <section className="world-field" aria-labelledby="os-time">
        <h3 className="ask ask--small" id="os-time">
          1日に作る時間は、何分まで
        </h3>
        <RadioSeg name="os-time" labelledBy="os-time" options={TIME_OPTIONS} value={wish.minutes} onChange={(minutes) => edit({ minutes })} />
        {wish.minutes === null ? <p className="hint">今は、曜日ごとの設定です（{cookTimeDetail(settings)}）。選ぶと、どの日も同じになります。</p> : null}
      </section>

      {foods.length > 0 ? (
        <section className="world-field" aria-labelledby="os-food">
          <h3 className="ask ask--small" id="os-food">
            使い切りたい物
          </h3>
          <ul className="os-tiles" aria-label="使い切りたい物（なければ、選ばなくてかまいません）">
            {shownFoods.map((x) => (
              <Tile
                key={x.id}
                on={wish.useUp.includes(x.id)}
                name={x.name}
                note={x.inStock ? '家にある' : undefined}
                art={<Art name={ingredientArt(x.id) ?? 'basket'} size={42} />}
                onPick={() => edit({ useUp: toggle(wish.useUp, x.id) })}
              />
            ))}
          </ul>
          {shownFoods.length < foods.length ? (
            <button type="button" className="text-btn" onClick={() => setAllFoods(true)}>
              ほかの物も見る
            </button>
          ) : null}
          <p className="hint">選んだ物を使う料理を、早い日に入れます。なければ、選ばなくてかまいません。</p>
        </section>
      ) : null}

      <p className="hint">{SAVED_NOTE}</p>
    </Sheet>
  );
}

/** 作る時間の選び方（短い順。「こだわらない」は、いちばん右）。 */
const TIME_OPTIONS = [...COOK_TIME_OPTIONS].sort((a, b) => (a.value || 999) - (b.value || 999));

/** 「11/12(木) 肉じゃが」。 */
function keptLine(state: AppState, catalog: Catalog, date: ISODate): string {
  const meal = state.meals.find((m) => m.date === date);
  return `${formatJa(date)} ${meal ? mainNameOf(state, catalog, meal) : ''}`;
}

/** 絵と名前の、小さな札（国・使い切りたい物）。 */
function Tile({ on, name, note, art, disabled = false, onPick }: { on: boolean; name: string; note?: string; art: ReactNode; disabled?: boolean; onPick: () => void }) {
  return (
    <li>
      <button type="button" className={cls('os-tile', on && 'is-on')} aria-pressed={on} disabled={disabled} onClick={onPick}>
        <span className="os-tile-art">{art}</span>
        <span className="os-tile-name">{name}</span>
        {note ? <span className="os-tile-note">{note}</span> : null}
        {on ? <Tick /> : null}
      </button>
    </li>
  );
}

// ---------------------------------------------------------------------------
// 2. 3枚のカード
// ---------------------------------------------------------------------------

function CardsStep({ state, catalog, tools, onOpen, onBack }: OsusumeProps) {
  const { desk, draft, busy } = tools;
  if (busy?.kind === 'plans' || !desk) {
    return (
      <Sheet id="osusume-cards" title="今週のおすすめ" onBack={onBack}>
        <Waiting days={wishDays(state, catalog, tools.wish).open.length} ai={busy?.ai ?? false} onSkip={tools.skipAi} />
      </Sheet>
    );
  }
  const plans = desk.drafts.map((d) => d.plan);
  const safety = safetyText(state.household, plans.length);
  const cheapest = plans.length === 0 ? cheapestMiss(desk.misses) : null;
  const raise = (needed: number) => tools.make({ budget: needed });
  return (
    <Sheet
      id="osusume-cards"
      title="今週のおすすめ"
      onBack={onBack}
      footer={
        draft ? (
          <button type="button" className="btn btn--primary btn--big" onClick={() => onOpen('week')}>
            「{draft.plan.title}」を見る
          </button>
        ) : cheapest ? (
          <button type="button" className="btn btn--primary btn--big" onClick={() => raise(cheapest.needed)}>
            予算を{plainYen(cheapest.needed)}にして組む
          </button>
        ) : (
          <button type="button" className="btn btn--primary btn--big" onClick={() => onOpen('wish')}>
            希望をえらび直す
          </button>
        )
      }
    >
      <div className="os-wish">
        <ul className="os-wish-chips" aria-label="選んだ希望">
          {wishChips(state, catalog, desk.wish).map((t) => (
            <li key={t} className="os-wish-chip num">
              {t}
            </li>
          ))}
        </ul>
        <WishButton onOpen={onOpen} />
      </div>

      {plans.length > 0 ? (
        <div className="os-plans" role="radiogroup" aria-label="1週間の案">
          {desk.drafts.map((d) => (
            <PlanCard key={d.plan.theme} state={state} catalog={catalog} draft={d} limit={desk.wish.minutes} on={d === draft} onPick={() => tools.pick(d.plan.theme)} />
          ))}
        </div>
      ) : (
        <NoPlans desk={desk} />
      )}
      {plans.length > 0
        ? desk.misses.map((m) => (
            <div key={m.theme} className="os-plan os-plan--miss">
              <p className="os-plan-head">
                <span className="os-plan-name">{m.title}</span>
              </p>
              <p className="os-plan-miss">{planMissText(m)}</p>
              {m.kind === 'budget' ? (
                <button type="button" className="btn" onClick={() => raise(m.needed)}>
                  予算を{plainYen(m.needed)}にして組む
                </button>
              ) : null}
            </div>
          ))
        : null}

      {safety ? (
        <p className="os-safe">
          <Icon name="check" size={19} />
          {safety}
        </p>
      ) : null}
      {plans.some((p) => cautionDays(p) > 0) ? <p className="hint">「注意」のある日は、次の画面で中身を読んでください。</p> : null}
      {plans.length > 0 ? (
        <p className="hint">
          {sourceText(plans, desk.ai)}
          {costNote(extrasIn(plans, state.household.settings, extrasLabelOf), hasPast(state, catalog, desk))}
        </p>
      ) : null}
      {plans.length > 0 ? (
        <div className="os-more">
          <button type="button" className="btn" onClick={tools.another}>
            ほかの3案を見る
          </button>
          {desk.before ? (
            <button type="button" className="text-btn" onClick={tools.goBefore}>
              1つ前の3案に戻る
            </button>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}

/** ［変える］：希望の画面に戻る（作った案は、そのまま残る）。 */
function WishButton({ onOpen }: Pick<OsusumeProps, 'onOpen'>) {
  return (
    <button type="button" className="text-btn os-wish-btn" aria-label="希望を変える" onClick={() => onOpen('wish')}>
      変える
    </button>
  );
}

/** 食費の合計に、もう過ぎた日の分が入っているか。 */
function hasPast(state: AppState, catalog: Catalog, desk: OsusumeDesk): boolean {
  const first = desk.drafts[0]?.plan.meals[0]?.date;
  if (!first || first === desk.wish.weekStart) return false;
  return weekCost({ ...state, meals: state.meals.filter((m) => m.date < first) }, catalog, desk.wish.weekStart).dinners > 0;
}

/** 案を作っているあいだ（カードの形だけを先に出す）。days：これから決める日の数。 */
function Waiting({ days, ai, onSkip }: { days: number; ai: boolean; onSkip: () => void }) {
  const topRef = useRef<HTMLDivElement>(null);
  // ［ほかの3案を見る］は下のほうで押すので、いちばん上に戻す。
  useEffect(() => toSheetTop(topRef.current), []);
  return (
    <>
      <div className="os-wait" ref={topRef}>
        <p className="os-wait-text" role="status">
          {ai ? 'AI が、3つの案を考えています…' : '3つの案を考えています…'}
        </p>
        {ai ? (
          <>
            <p className="hint">少し時間がかかることがあります。</p>
            <button type="button" className="btn" onClick={onSkip}>
              待たずに、アプリの計算で見る
            </button>
          </>
        ) : null}
      </div>
      <div className="os-plans" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="os-plan os-plan--wait">
            <span className="os-wait-bar" />
            <span className="os-plan-days">
              {Array.from({ length: days }, (_, k) => (
                <span key={k} className="os-wait-dot" />
              ))}
            </span>
            <span className="os-wait-bar os-wait-bar--long" />
          </div>
        ))}
      </div>
    </>
  );
}

/** 1枚も出せなかったとき。 */
function NoPlans({ desk }: { desk: OsusumeDesk }) {
  const cheapest = cheapestMiss(desk.misses);
  const text = cheapest
    ? `予算 ${plainYen(desk.wish.budget ?? 0)}の中では、組めませんでした。いちばん安い「${cheapest.title}」なら、あと約${plainYen(cheapest.short)}で組めます。`
    : desk.misses[0]
      ? planMissText(desk.misses[0])
      : 'この週には、もう決める日がありません。ほかの週か曜日を選んでください。';
  return (
    <div className="os-plan os-plan--miss" role="status">
      <p className="os-plan-miss">{text}</p>
      {cheapest ? <p className="hint">値段は全国の平均くらいの目安です。人数・曜日・国を変えても、組めることがあります。</p> : null}
    </div>
  );
}

/** その案の夕食の名前を、日の順に並べる（読み上げは、絵のほうの名前を使う）。 */
function planNames(state: AppState, catalog: Catalog, plan: OsusumePlan): ReactNode {
  const names = plan.meals.filter((m) => !nobodyEats(state, m)).map((m) => shortDishName(mainNameOf(state, catalog, m)));
  return names.map((n, i) => (
    <span key={i} aria-hidden="true">
      <NameText name={n} />
      {i < names.length - 1 ? '・' : ''}
    </span>
  ));
}

function PlanCard({
  state,
  catalog,
  draft,
  limit,
  on,
  onPick,
}: {
  state: AppState;
  catalog: Catalog;
  draft: OsusumeDraft;
  /** 希望の時間（分）。 */
  limit: number | null;
  on: boolean;
  onPick: () => void;
}) {
  const { plan } = draft;
  const id = `os-plan-${plan.theme}`;
  const caution = cautionDays(plan);
  return (
    <div className={cls('os-plan', on && 'is-on')} data-plan={plan.theme}>
      <input
        type="radio"
        name="osusume-plan"
        className="os-plan-radio"
        checked={on}
        onChange={onPick}
        aria-labelledby={`${id}-name`}
        aria-describedby={`${id}-facts ${id}-why`}
      />
      <p className="os-plan-head">
        <span className="os-plan-name" id={`${id}-name`}>
          {plan.title}
        </span>
        {plan.badge ? <span className="badge badge--new-land">{plan.badge}</span> : null}
        {draft.past.length > 0 ? <span className="badge badge--planned">直した案</span> : null}
        {caution > 0 ? <span className="badge badge--warn num">注意 {caution}日</span> : null}
      </p>
      <ol className="os-plan-days" aria-label={`${plan.title}の夕食`}>
        {plan.meals.map((m) => (
          <li key={m.date}>
            <ArtCluster names={mealArt(state, catalog, m)} size={52} />
            <span className="os-plan-wd">{WEEKDAY_JA[weekdayOf(m.date)]}</span>
            <span className="sr-only">{nobodyEats(state, m) ? '夕食なし' : mainNameOf(state, catalog, m)}</span>
          </li>
        ))}
      </ol>
      {on ? <p className="os-plan-names">{planNames(state, catalog, plan)}</p> : null}
      <p className="os-plan-facts num" id={`${id}-facts`}>
        <span>
          食費 <strong>{yenText(plan.cost.total)}</strong>
        </span>
        <span>
          1日 平均 <strong>{plan.average}分</strong>
        </span>
      </p>
      <ul className="os-plan-why" id={`${id}-why`}>
        {plan.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
        {plan.over.length > 0 && limit ? <li className="num">{`${limit}分をこえる日が、${plan.over.length}日あります`}</li> : null}
      </ul>
      {on ? <Tick /> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. 1週間の中身
// ---------------------------------------------------------------------------

function WeekStep({ state, catalog, tools, desk, draft, onOpen, onDecide, onBack }: OsusumeProps & { desk: OsusumeDesk; draft: OsusumeDraft }) {
  const { plan, said } = draft;
  const { wish } = desk;
  const busy = tools.busy?.kind === 'ask' ? tools.busy : null;
  const kept = useMemo(() => new Set(wish.keepMine ? osusumeKeptDates(state, catalog, wish) : []), [state, catalog, wish]);
  const store = useMemo(() => osusumeStoreCost(state, catalog, wish, plan), [state, catalog, wish, plan]);
  /** ほかの料理を見ている日。 */
  const [open, setOpen] = useState<ISODate | null>(null);
  const free = plan.meals.filter((m) => !kept.has(m.date) && !nobodyEats(state, m)).map((m) => m.date);

  return (
    <Sheet
      id="osusume-week"
      title={plan.title}
      onBack={onBack}
      footer={
        <>
          <p className="os-by">決めると、献立と買い物リストがこのとおりになります。</p>
          <button type="button" className="btn btn--primary btn--big" disabled={busy !== null} onClick={onDecide}>
            この1週間に決める
          </button>
        </>
      }
    >
      <section className="panel week-cost os-cost" aria-label="食費と時間の目安">
        <WishButton onOpen={onOpen} />
        <CostMeter label="食費" cost={plan.cost} budget={wish.budget} extrasLabel={extrasLabelOf(state.household.settings)} />
        {store > 0 ? (
          <p className="hint num">
            <Breaks text={`買い物では、パック単位で買うので、${yenText(store)}の見込みです。`} />
          </p>
        ) : null}
        <p className="hint num">
          <Breaks text={`作る時間は、1日 平均 ${plan.average}分${plan.longest > plan.average ? `、長い日で ${plan.longest}分` : ''}です。`} />
        </p>
      </section>

      <p className="sr-only" role="status">
        {said?.at === 'day' ? said.reply : ''}
      </p>
      <ol className="os-days" aria-label="1週間の夕食">
        {plan.meals.map((m) => (
          <DayRow
            key={m.date}
            state={state}
            catalog={catalog}
            tools={tools}
            desk={desk}
            plan={plan}
            meal={m}
            kept={kept.has(m.date)}
            changed={said?.changed.includes(m.date) ?? false}
            said={said?.at === 'day' && said.changed[0] === m.date ? said.reply : null}
            canUndo={draft.past.length > 0}
            open={open === m.date}
            busy={busy !== null}
            onToggle={() => setOpen((cur) => (cur === m.date ? null : m.date))}
            onDone={() => setOpen(null)}
          />
        ))}
      </ol>

      <AskBox tools={tools} draft={draft} dates={free} />
    </Sheet>
  );
}

function DayRow({
  state,
  catalog,
  tools,
  desk,
  plan,
  meal,
  kept,
  changed,
  said,
  canUndo,
  open,
  busy,
  onToggle,
  onDone,
}: {
  state: AppState;
  catalog: Catalog;
  tools: OsusumeTools;
  desk: OsusumeDesk;
  plan: OsusumePlan;
  meal: PlannedMeal;
  /** 前から自分で決めていた日（替えない）。 */
  kept: boolean;
  changed: boolean;
  /** この行の下に出す返事（この日を替えたとき）。 */
  said: string | null;
  canUndo: boolean;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onDone: () => void;
}) {
  const swapRef = useRef<HTMLButtonElement>(null);
  const { date } = meal;
  const none = nobodyEats(state, meal);
  const names = meal.dishIds.map((id) => findDish(state, catalog, id)?.name ?? id);
  const over = plan.over.includes(date);
  const wd = WEEKDAY_JA[weekdayOf(date)];
  /** 替えたあと・戻したあとは、同じ日の⇄にフォーカスを戻す（押したボタンは消えるため）。 */
  const back = () => swapRef.current?.focus({ preventScroll: true });
  return (
    <li className={cls('os-day', changed && 'is-changed')} data-date={date}>
      <div className="os-day-line">
        <span className="os-day-wd">
          <span className="os-wd">{wd}</span>
          <span className="os-md num">{mdText(date)}</span>
        </span>
        <ArtCluster names={mealArt(state, catalog, meal)} size={54} />
        <span className="os-day-text">
          <span className="os-day-name">
            <NameText name={none ? NO_DINNER_TEXT : (names[0] ?? '外食など')} />
          </span>
          {none ? null : (
            <>
              <span className={cls('os-day-fact', 'num', over && 'is-over')}>
                {dayFact(state, catalog, meal)}
                {over && desk.wish.minutes ? `（${desk.wish.minutes}分をこえます）` : ''}
              </span>
              {names.length > 1 ? (
                <span className="os-day-sides">
                  <NameText name={names.slice(1).join('・')} />
                </span>
              ) : null}
            </>
          )}
          {(meal.kind === 'raku' && !none) || kept || changed ? (
            <span className="os-day-tags">
              {meal.kind === 'raku' && !none ? <RakuBadge /> : null}
              {kept ? <span className="badge badge--planned">自分で決めた日</span> : null}
              {changed ? (
                <span className="os-changed">
                  <Icon name="check" size={15} />
                  替えました
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
        {none || kept ? null : (
          <button
            type="button"
            className="os-swap"
            ref={swapRef}
            aria-label={`${wd}曜の料理を替える`}
            aria-expanded={open}
            disabled={busy}
            onClick={onToggle}
          >
            <Icon name="swap" size={22} />
          </button>
        )}
      </div>
      {none ? null : <Warnings lines={meal.warnings} />}
      {said ? (
        <p className="os-day-said">
          {said}
          {canUndo ? (
            <button
              type="button"
              className="text-btn"
              disabled={busy}
              onClick={() => {
                tools.undo('day');
                back();
              }}
            >
              元に戻す
            </button>
          ) : null}
        </p>
      ) : null}
      {open ? (
        <SwapOptions
          state={state}
          catalog={catalog}
          desk={desk}
          plan={plan}
          meal={meal}
          busy={busy}
          onPick={(ids) => {
            tools.swap(date, ids);
            back();
            onDone();
          }}
          onClose={() => {
            back();
            onDone();
          }}
        />
      ) : null}
    </li>
  );
}

/** 1回に出す、ほかの料理の数（これより少なければ、もう続きはない）。 */
const SWAP_COUNT = 3;

function SwapOptions({
  state,
  catalog,
  desk,
  plan,
  meal,
  busy,
  onPick,
  onClose,
}: {
  state: AppState;
  catalog: Catalog;
  desk: OsusumeDesk;
  plan: OsusumePlan;
  meal: PlannedMeal;
  busy: boolean;
  onPick: (dishIds: string[]) => void;
  onClose: () => void;
}) {
  /** もう見せた主菜（［ほかの料理も見る］で、次の3つを出す）。 */
  const [tried, setTried] = useState<string[]>([]);
  const { date } = meal;
  const options = useMemo(
    () =>
      osusumeOptions(state, catalog, desk.wish, plan, date, tried, SWAP_COUNT).map((ids) => {
        const next = swapOsusumeDay(state, catalog, desk.wish, plan, date, ids);
        const after = next.meals.find((m) => m.date === date) ?? { ...meal, dishIds: ids };
        return { ids, after, diff: next.cost.total - plan.cost.total };
      }),
    [state, catalog, desk.wish, plan, date, tried],
  );
  const wd = WEEKDAY_JA[weekdayOf(date)];
  return (
    <div className="os-alts" role="group" aria-label={`${wd}曜のほかの料理`}>
      {options.length === 0 ? (
        <p className="hint" role="status">
          {tried.length > 0 ? 'ほかに合う料理は、もうありません。' : '予算と時間に合う、ほかの料理が見つかりませんでした。'}
        </p>
      ) : (
        options.map((o) => {
          const names = o.ids.map((id) => findDish(state, catalog, id)?.name ?? id);
          return (
            <button key={o.ids.join()} type="button" className="os-alt" disabled={busy} onClick={() => onPick(o.ids)}>
              <ArtCluster names={mealArt(state, catalog, o.after)} size={50} />
              <span className="os-day-text">
                <span className="os-day-name">
                  <NameText name={names[0] ?? ''} />
                </span>
                {names.length > 1 ? (
                  <span className="os-day-sides">
                    <NameText name={names.slice(1).join('・')} />
                  </span>
                ) : null}
                <span className="os-day-fact num">
                  {[o.after.country ? dayFact(state, catalog, o.after) : `${mealMinutes(state, catalog, o.after)}分`, yenDiffText(o.diff)].join('・')}
                </span>
              </span>
            </button>
          );
        })
      )}
      <div className="os-alts-foot">
        {options.length === SWAP_COUNT ? (
          <button type="button" className="text-btn" onClick={() => setTried((cur) => [...cur, ...options.map((o) => o.ids[0])])}>
            ほかの料理も見る
          </button>
        ) : tried.length > 0 ? (
          <button type="button" className="text-btn" onClick={() => setTried([])}>
            はじめの料理に戻る
          </button>
        ) : null}
        <button type="button" className="text-btn" onClick={onClose}>
          やめる
        </button>
      </div>
    </div>
  );
}

/** 書いて直す欄（「もっとさっぱり」「魚を増やして」）。返事は、欄のすぐ上に出す。 */
function AskBox({ tools, draft, dates }: { tools: OsusumeTools; draft: OsusumeDraft; dates: ISODate[] }) {
  const [text, setText] = useDraftText('osusume-ask');
  const composing = useRef(false);
  const replyRef = useRef<HTMLParagraphElement>(null);
  const busy = tools.busy?.kind === 'ask' ? tools.busy : null;
  const said = draft.said?.at === 'ask' ? draft.said : null;
  const send = (value: string) => {
    if (busy || value.trim() === '') return;
    tools.ask(value);
    setText('');
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // 日本語入力の変換中の Enter は、確定のための Enter なので送らない。
    if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
    send(text);
  };
  if (dates.length === 0) return null;
  return (
    <section className="world-field os-ask" aria-labelledby="os-ask">
      <h3 className="ask ask--small" id="os-ask">
        書いて直す
      </h3>
      <div className="os-talk" aria-live="polite">
        {busy ? (
          <>
            <p className="bubble bubble--user">{busy.text}</p>
            <p className="os-thinking">
              {busy.ai ? 'AI が考えています…' : '考えています…'}
              {busy.ai ? (
                <button type="button" className="text-btn" onClick={tools.skipAi}>
                  やめる
                </button>
              ) : null}
            </p>
          </>
        ) : said ? (
          <>
            {said.text ? <p className="bubble bubble--user">{said.text}</p> : null}
            <p className="bubble bubble--bot" ref={replyRef} tabIndex={-1}>
              {said.reply}
            </p>
            {said.byAi ? <p className="hint">料理は AI が選び、アレルギーと食費は、アプリが確かめました。</p> : null}
            {said.changed.length > 0 && draft.past.length > 0 ? (
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  tools.undo('ask');
                  replyRef.current?.focus({ preventScroll: true });
                }}
              >
                元に戻す
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      <form
        className="os-ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <label className="composer-field">
          <input
            id="osusume-ask-input"
            type="text"
            aria-label="どんなふうに直しますか"
            placeholder="例：もう少し、さっぱりした料理に"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={200}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
          />
        </label>
        <button type="submit" className="send-btn" disabled={busy !== null || !text.trim()}>
          送る
        </button>
      </form>
      <div className="chips" role="group" aria-label="書き方の例（押すと送ります）">
        {askExamples(dates, ASK_EXAMPLES).map((t) => (
          <button key={t} type="button" className="chip" disabled={busy !== null} onClick={() => send(t)}>
            {t}
          </button>
        ))}
      </div>
    </section>
  );
}
