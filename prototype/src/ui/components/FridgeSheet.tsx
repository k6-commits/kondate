// 「いまある物で作る」の2つの画面：家にある食材を選ぶ → 作れる料理から1つ選んで、その日の夕食にする。
// 選びかけは useFridge.ts、札の決まりと文は fridge.ts、作れる料理の計算はエンジン。決めるまで、献立も在庫も変えない。
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type {
  AppState,
  Catalog,
  FridgeBuy,
  FridgeChoice,
  FridgeDish,
  FridgeFood,
  FridgeGroup,
  FridgeMeal,
  ISODate,
  StockLevel,
} from '../../engine';
import { findDish, fridgeDays, fridgeDishes, fridgeFoods, fridgeMeal, yenText } from '../../engine';
import { dishArt, ingredientArt } from '../art';
import { useDraftText } from '../drafts';
import {
  BUYS_FIRST,
  DISHES_FIRST,
  FOOD_TEXT_EXAMPLE,
  FOOD_TEXT_MAX,
  GROUP_JUMP,
  LEVEL_LABEL,
  buyOf,
  chosenFoods,
  countText,
  dayText,
  dishOf,
  dishSwapText,
  firstOf,
  foodNotes,
  groupNote,
  levelOf,
  mealTexts,
  nextLevel,
  nowText,
  picksOf,
} from '../fridge';
import type { FridgeStep } from '../fridge';
import { cls } from '../lib';
import { safetyText } from '../osusume';
import type { FridgeTools } from '../useFridge';
import { Art, ArtCluster } from './Art';
import { RadioSeg } from './Forms';
import { Icon, Tick } from './Icon';
import { RakuBadge, Warnings } from './MealDetails';
import { NameText } from './NameText';
import { Sheet, scrollInSheet } from './Sheet';

interface FridgeProps {
  state: AppState;
  catalog: Catalog;
  tools: FridgeTools;
  /** 食材を選ぶ画面・作れる料理の画面を開く。 */
  onOpen: (step: FridgeStep) => void;
  /** その料理に決める。 */
  onDecide: (choice: FridgeChoice, dish: FridgeDish) => void;
  onBack: () => void;
}

const TITLE: Readonly<Record<FridgeStep, string>> = { foods: 'いまある物で作る', dishes: '作れる料理' };

export function FridgeSheet({ step, ...props }: FridgeProps & { step: FridgeStep }) {
  const { state, catalog, tools, onBack } = props;
  const days = useMemo(() => fridgeDays(state), [state]);
  const date = tools.date !== null && days.includes(tools.date) ? tools.date : (days[0] ?? null);
  const groups = useMemo(() => (date ? fridgeFoods(state, catalog, date) : []), [state, catalog, date]);
  if (date === null) {
    return (
      <Sheet id={SHEET_ID[step]} title={TITLE[step]} onBack={onBack}>
        <p className="empty">いま決められる夕食がありません。</p>
        <p className="hint">次の献立ができると、ここで選べます。</p>
      </Sheet>
    );
  }
  const Step = step === 'foods' ? FoodsStep : DishesStep;
  return <Step {...props} days={days} date={date} groups={groups} />;
}

const SHEET_ID: Readonly<Record<FridgeStep, string>> = { foods: 'fridge', dishes: 'fridge-dishes' };

interface StepProps extends FridgeProps {
  days: ISODate[];
  date: ISODate;
  groups: FridgeGroup[];
}

const foodArt = (id: string): string => ingredientArt(id) ?? 'basket';

// ---------------------------------------------------------------------------
// 1. 家にある食材を選ぶ
// ---------------------------------------------------------------------------

function FoodsStep({ state, catalog, tools, date, groups, onOpen, onBack }: StepProps) {
  const { edits } = tools;
  // 札の色はすぐ変え、作れる料理の数は、そのあとで数え直す（古いスマホでも、押した手ごたえを遅らせない）。
  const late = useDeferredValue(edits);
  const result = useMemo(() => fridgeDishes(state, catalog, date, picksOf(groups, late)), [state, catalog, date, groups, late]);
  const chosen = chosenFoods(groups, edits);
  const none = result.ready.length === 0 && result.oneMore.length === 0;
  return (
    <Sheet
      id="fridge"
      title={TITLE.foods}
      onBack={onBack}
      footer={
        <>
          <p className="os-by num" role="status">
            {countText(result)}
          </p>
          <button type="button" className="btn btn--primary btn--big" disabled={none} onClick={() => onOpen('dishes')}>
            作れる料理を見る
          </button>
        </>
      }
    >
      <p className="hint">家にある食材を選ぶと、{dayText(state.today, date)}の夕食に作れる料理が出ます。</p>
      <Shelves chosen={chosen} />
      <AddBox tools={tools} catalog={catalog} date={date} groups={groups} />
      <nav className="toc fr-toc" aria-label="食材の目次">
        {groups.map((g) => (
          <button
            key={g.key}
            type="button"
            className="toc-btn"
            onClick={() => {
              const el = document.getElementById(`fridge-${g.key}`);
              scrollInSheet(el);
              el?.focus({ preventScroll: true });
            }}
          >
            <Art name={GROUP_JUMP[g.key].art} size={40} />
            <span>{GROUP_JUMP[g.key].label}</span>
          </button>
        ))}
      </nav>
      <p className="hint">1回押すと「ある」、もう1回で「少し」、もう1回で消えます。お米と調味料は、家にあるものとして数えます。</p>
      {groups.map((g) => {
        const note = groupNote(g);
        return (
          <section key={g.key} className="world-field" aria-labelledby={`fridge-${g.key}`}>
            <h3 className="ask ask--small fr-group" id={`fridge-${g.key}`} tabIndex={-1}>
              {g.label}
            </h3>
            {note ? <p className="hint">{note}</p> : null}
            <ul className="os-tiles fr-tiles" aria-labelledby={`fridge-${g.key}`}>
              {g.foods.map((f) => (
                <FoodTile
                  key={f.id}
                  state={state}
                  food={f}
                  level={levelOf(f, edits)}
                  onPick={() => tools.setLevel(f, nextLevel(f, levelOf(f, edits)))}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </Sheet>
  );
}

/** 棚に並べる数（1段の数と、段の数）。これより多ければ、さいごの1つを「ほかn品」にする。 */
const PER_SHELF = 6;
const SHELVES = 2;

/** 選んだ食材を並べた冷蔵庫の棚（見るだけ。高さは変えない：札を押したときに、下の札を動かさない）。 */
function Shelves({ chosen }: { chosen: { food: FridgeFood; level: StockLevel }[] }) {
  const room = PER_SHELF * SHELVES;
  const shown = chosen.length > room ? chosen.slice(0, room - 1) : chosen;
  const rest = chosen.length - shown.length;
  return (
    <section className="fr-fridge" aria-label="いまある物">
      <p className="fr-fridge-head">
        いまある物 <strong className="num">{chosen.length}品</strong>
        <span className="sr-only">{chosen.length > 0 ? `：${chosen.map((x) => x.food.name).join('、')}` : ''}</span>
      </p>
      {chosen.length === 0 ? <p className="fr-empty">まだ空っぽです。下から選んでください。</p> : null}
      {Array.from({ length: SHELVES }, (_, row) => (
        <ul key={row} className="fr-shelf" aria-hidden="true">
          {shown.slice(row * PER_SHELF, (row + 1) * PER_SHELF).map(({ food, level }) => (
            <li key={food.id} className={cls('fr-item', level === 'some' && 'is-some')}>
              <Art name={foodArt(food.id)} size={44} />
            </li>
          ))}
          {row === SHELVES - 1 && rest > 0 ? <li className="fr-rest num">ほか{rest}品</li> : null}
        </ul>
      ))}
    </section>
  );
}

/** 書いて足す欄（「キャベツ、にんじん少し」）。返事は、欄のすぐ下に出す。 */
function AddBox({ tools, catalog, date, groups }: { tools: FridgeTools; catalog: Catalog; date: ISODate; groups: FridgeGroup[] }) {
  const [text, setText] = useDraftText('fridge-text');
  // さいごの返事は、次に書くまで残す（札を押すたびに消すと、押した札の場所が動く）。
  const [reply, setReply] = useState<string[]>([]);
  const composing = useRef(false);
  const send = () => {
    if (text.trim() === '') return;
    setReply(tools.addText(catalog, date, groups, text));
    setText('');
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // 日本語入力の変換中の Enter は、確定のための Enter なので足さない。
    if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
    send();
  };
  return (
    <div className="fr-add">
      <form
        className="os-ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <label className="composer-field">
          <input
            type="text"
            aria-label="食材を書いて足す"
            placeholder={`例：${FOOD_TEXT_EXAMPLE}`}
            autoComplete="off"
            enterKeyHint="done"
            maxLength={FOOD_TEXT_MAX}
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
        <button type="submit" className="send-btn" disabled={!text.trim()}>
          足す
        </button>
      </form>
      <div className="fr-reply" role="status">
        {reply.map((t) => (
          <p key={t}>{t}</p>
        ))}
      </div>
    </div>
  );
}

/** 食材の札。右上に「ある」「少し」を出す（色だけにしない）。 */
function FoodTile({ state, food, level, onPick }: { state: AppState; food: FridgeFood; level: StockLevel; onPick: () => void }) {
  const on = level !== 'none';
  return (
    <li>
      <button
        type="button"
        className={cls('os-tile', 'fr-tile', on && 'is-on', level === 'some' && 'is-some')}
        aria-pressed={level === 'some' ? 'mixed' : on}
        onClick={onPick}
      >
        <span className="os-tile-art">
          <Art name={foodArt(food.id)} size={46} />
        </span>
        <span className="os-tile-name">
          <NameText name={food.name} />
        </span>
        {foodNotes(state, food).map((n) => (
          <span key={n.text} className={cls('os-tile-note', 'num', n.old && 'is-old')}>
            {n.text}
          </span>
        ))}
        {on ? <span className="fr-level">{LEVEL_LABEL[level]}</span> : null}
      </button>
    </li>
  );
}

// ---------------------------------------------------------------------------
// 2. 作れる料理
// ---------------------------------------------------------------------------

function DishesStep({ state, catalog, tools, days, date, groups, onOpen, onDecide, onBack }: StepProps) {
  const picks = useMemo(() => picksOf(groups, tools.edits), [groups, tools.edits]);
  const result = useMemo(() => fridgeDishes(state, catalog, date, picks), [state, catalog, date, picks]);
  const { ready, oneMore, buys, tooOld } = result;
  const buy = buyOf(result, tools.buyId, tools.dishId);
  const dish = dishOf(result, tools.dishId, buy);
  const detail = useMemo(
    () => (dish ? fridgeMeal(state, catalog, { date, dishId: dish.dishId, picks }) : null),
    [state, catalog, date, dish?.dishId, picks],
  );
  const [all, setAll] = useState({ ready: false, oneMore: false, buys: false });
  const chosen = chosenFoods(groups, tools.edits);
  const planned = state.meals.find((m) => m.date === date)?.dishIds[0];
  const day = dayText(state.today, date);
  const safety = safetyText(state.household, 1);

  const card = (d: FridgeDish) => (
    <DishCard
      key={d.dishId}
      state={state}
      catalog={catalog}
      dish={d}
      now={planned === d.dishId}
      detail={d === dish ? detail : null}
      on={d === dish}
      onPick={() => tools.pickDish(d.dishId)}
    />
  );
  /** 料理の札を、はじめの数だけ出す（［ほかの料理も見る］で、ぜんぶ）。 */
  const cards = (list: FridgeDish[], key: 'ready' | 'oneMore', label: string): ReactNode => {
    const shown = firstOf(list, DISHES_FIRST, all[key], (d) => d === dish);
    return (
      <>
        <div className="os-plans" role="radiogroup" aria-label={label}>
          {shown.map(card)}
        </div>
        {shown.length < list.length ? (
          <button type="button" className="text-btn" onClick={() => setAll((cur) => ({ ...cur, [key]: true }))}>
            ほかの料理も見る（あと{list.length - shown.length}品）
          </button>
        ) : null}
      </>
    );
  };
  const shownBuys = firstOf(buys, BUYS_FIRST, all.buys, (b) => b === buy);

  return (
    <Sheet
      id="fridge-dishes"
      title={TITLE.dishes}
      onBack={onBack}
      footer={
        dish ? (
          <>
            <p className="os-by">
              「{dish.name}」{dish.buy ? `・買う物は${dish.buy.name}だけ` : '・いまある物だけで作れます'}
            </p>
            <button type="button" className="btn btn--primary btn--big" disabled={!detail} onClick={() => onDecide({ date, dishId: dish.dishId, picks }, dish)}>
              {day}の夕食にする
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--primary btn--big" onClick={() => onOpen('foods')}>
            食材を選び直す
          </button>
        )
      }
    >
      <section className="world-field" aria-labelledby="fridge-day">
        <h3 className="ask ask--small" id="fridge-day">
          いつの夕食にしますか
        </h3>
        {days.length > 1 ? (
          <RadioSeg
            name="fridge-day"
            labelledBy="fridge-day"
            even
            options={days.map((d) => ({ value: d, label: dayText(state.today, d) }))}
            value={date}
            onChange={tools.pickDate}
          />
        ) : null}
        <p className="hint num">{nowText(state, catalog, date)}</p>
      </section>

      <div className="fr-have">
        <span className="fr-have-label">
          いまある物 <strong className="num">{chosen.length}品</strong>
        </span>
        <span className="fr-have-art" aria-hidden="true">
          {chosen.map(({ food }) => (
            <Art key={food.id} name={foodArt(food.id)} size={30} />
          ))}
        </span>
        <button type="button" className="text-btn os-wish-btn" aria-label="いまある物を変える" onClick={() => onOpen('foods')}>
          変える
        </button>
      </div>
      {tooOld.length > 0 ? (
        <p className="os-notice">
          <Icon name="alert" size={17} />
          {tooOld.join('・')}は、{day}までもたないので、数えていません。
        </p>
      ) : null}

      <section className="world-field" aria-labelledby="fridge-ready">
        <h3 className="ask" id="fridge-ready">
          いまある物だけで<span className="fr-count num">{ready.length}品</span>
        </h3>
        {ready.length > 0 ? (
          cards(ready, 'ready', 'いまある物だけで作れる料理')
        ) : (
          <p className="hint">
            {oneMore.length > 0
              ? 'まだ見つかりません。下の「あと1品買えば」から選ぶか、いまある物を足してみてください。'
              : '見つかりませんでした。いまある物を、もう少し足してみてください。'}
          </p>
        )}
      </section>

      {buy ? (
        <section className="world-field" aria-labelledby="fridge-more">
          <h3 className="ask" id="fridge-more">
            あと1品買えば<span className="fr-count num">{oneMore.length}品</span>
          </h3>
          <p className="hint">買う物を押すと、作れる料理が出ます。</p>
          <ul className="os-tiles fr-buys" aria-label="買う物">
            {shownBuys.map((b) => (
              <BuyTile key={b.ingredientId} buy={b} on={b === buy} onPick={() => tools.pickBuy(b, dish)} />
            ))}
          </ul>
          {shownBuys.length < buys.length ? (
            <button type="button" className="text-btn" onClick={() => setAll((cur) => ({ ...cur, buys: true }))}>
              ほかの買う物も見る
            </button>
          ) : null}
          <h4 className="fr-sub">
            <NameText name={buy.name} />
            を買うと作れる料理
          </h4>
          {cards(
            oneMore.filter((d) => d.buy?.ingredientId === buy.ingredientId),
            'oneMore',
            `${buy.name}を買うと作れる料理`,
          )}
        </section>
      ) : null}

      {safety && dish ? (
        <p className="os-safe">
          <Icon name="check" size={19} />
          {safety}
        </p>
      ) : null}
      <p className="hint">傷んでいないかは、アプリでは分かりません。使う前に、見て確かめてください。値段は、全国の平均くらいの目安です。</p>
    </Sheet>
  );
}

/** 「あと1品」の札（食材の絵、作れるようになる料理の数、値段）。 */
function BuyTile({ buy, on, onPick }: { buy: FridgeBuy; on: boolean; onPick: () => void }) {
  return (
    <li>
      <button type="button" className={cls('os-tile', on && 'is-on')} aria-pressed={on} onClick={onPick}>
        <span className="os-tile-art">
          <Art name={foodArt(buy.ingredientId)} size={46} />
        </span>
        <span className="os-tile-name">
          <NameText name={buy.name} />
        </span>
        <span className="os-tile-note num">{buy.dishIds.length}品作れる</span>
        {buy.yen !== null ? <span className="os-tile-note num">{yenText(buy.yen)}</span> : null}
        {buy.note ? <span className="os-tile-note">{buy.note}</span> : null}
        {on ? <Tick /> : null}
      </button>
    </li>
  );
}

/** 作れる料理の札。選んでいる料理は、副菜や使う量、買い物リストがどうなるかまで見せる。 */
function DishCard({
  state,
  catalog,
  dish,
  now,
  detail,
  on,
  onPick,
}: {
  state: AppState;
  catalog: Catalog;
  dish: FridgeDish;
  /** いま、その日の献立に入っている料理か。 */
  now: boolean;
  detail: FridgeMeal | null;
  on: boolean;
  onPick: () => void;
}) {
  const id = `fridge-dish-${dish.dishId}`;
  const found = findDish(state, catalog, dish.dishId);
  const swapped = dishSwapText(catalog, dish);
  const sides = detail?.meal.dishIds.slice(1).map((x) => findDish(state, catalog, x)?.name ?? x) ?? [];
  const uses = detail?.foods ?? dish.foods.map((x) => ({ id: x, name: catalog.ingredientById.get(x)?.name ?? x, amount: '' }));
  const need = detail?.buy ?? dish.buy;
  const texts = detail ? mealTexts(state, detail) : swapped ? [swapped] : [];
  const warnings = detail?.meal.warnings ?? [];
  const notices = (detail?.notices ?? dish.notices).filter((n) => !warnings.includes(n));
  return (
    <div className={cls('os-plan', 'fr-dish', on && 'is-on')} data-dish={dish.dishId}>
      <input type="radio" name="fridge-dish" className="os-plan-radio" checked={on} onChange={onPick} aria-labelledby={`${id}-name`} aria-describedby={`${id}-body`} />
      <div className="fr-dish-line">
        <ArtCluster names={found ? dishArt(found, catalog) : []} size={64} />
        <div className="os-day-text">
          <span className="os-day-name" id={`${id}-name`}>
            <NameText name={dish.name} />
          </span>
          <span className="os-day-fact num">{[`${dish.minutes}分`, dish.reason].filter(Boolean).join('・')}</span>
          {dish.role === 'raku' || now ? (
            <span className="os-day-tags">
              {dish.role === 'raku' ? <RakuBadge /> : null}
              {now ? <span className="badge badge--planned">いまの献立</span> : null}
            </span>
          ) : null}
        </div>
      </div>
      <div className="fr-dish-body" id={`${id}-body`}>
        {sides.length > 0 ? (
          <p className="fr-line">
            <span className="fr-key">いっしょに</span>
            <NameText name={sides.join('・')} />
          </p>
        ) : null}
        <ul className="fr-uses" aria-label="使う物">
          {uses.map((f) => (
            <li key={f.id} className="fr-use num">
              <Art name={foodArt(f.id)} size={24} />
              {f.name}
              {f.amount ? <span className="fr-amount">{f.amount}</span> : null}
            </li>
          ))}
          {need ? (
            <li className="fr-use fr-use--buy num">
              <Icon name="basket" size={18} />
              買う：{need.name}
              {on ? <span className="fr-amount">{[need.quantity, need.yen !== null ? yenText(need.yen) : null, need.note].filter(Boolean).join('・')}</span> : null}
            </li>
          ) : null}
          {uses.length === 0 && !need ? <li className="fr-use">家にある調味料とお米で作れます</li> : null}
        </ul>
        {texts.length > 0 ? <p className="fr-text">{texts.join('')}</p> : null}
        {notices.length > 0 ? (
          <ul className="fr-notices">
            {notices.map((n) => (
              <li key={n}>
                <Icon name="alert" size={15} />
                {n}
              </li>
            ))}
          </ul>
        ) : null}
        <Warnings lines={warnings} />
      </div>
      {on ? <Tick /> : null}
    </div>
  );
}
