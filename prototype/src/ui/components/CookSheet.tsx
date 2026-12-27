// 料理モード：作り方を1手順ずつ、大きな字で出す。材料 → 手順 → できあがり の順に、下の大きなボタンで進む。
// 主菜・副菜・汁物は上の札で行き来でき、進んだ所は料理ごとに覚えている。タイマーは、画面を移っても動き続ける（App が持つ）。
import { Fragment, useEffect, useRef } from 'react';
import type { AppState, Catalog, CookingRecipe, CookingStep, ISODate, PlannedMeal, RecipeAmount } from '../../engine';
import { dishWarnings, findDish, formatJa, swapSentences } from '../../engine';
import { unlock } from '../alarm';
import { dishArt, ingredientArt } from '../art';
import type { CookSession, CookTimer } from '../cook';
import {
  clockLabel,
  clockText,
  cookMeal,
  cookRecipes,
  extendTimer,
  goToTimer,
  isDone,
  lastPage,
  overText,
  pageOf,
  sameTimer,
  startTimer,
  stopTimer,
} from '../cook';
import { SERVINGS_NOTE, cls, eatersOf, hasPartialServings, servingsLabel } from '../lib';
import { phrases } from '../phrases';
import { useNow, useWakeLock } from '../useCook';
import type { TimerNotice } from '../useNotices';
import { shortDishName } from '../world';
import { Art, ArtCluster } from './Art';
import { CookTimers } from './CookTimers';
import { Icon } from './Icon';
import { Warnings } from './MealDetails';
import { NameText } from './NameText';

export function CookSheet({
  state,
  catalog,
  cook,
  onChange,
  onCooked,
  onClose,
  timerNotice = 'app',
  onTimerStart,
  onTimerExact,
}: {
  state: AppState;
  catalog: Catalog;
  cook: CookSession;
  /** 見る料理・ページ・タイマーを変える。 */
  onChange: (next: CookSession) => void;
  /** ［作った］：その日の献立を、作ったと記録する。 */
  onCooked: (date: ISODate) => void;
  onClose: () => void;
  /** タイマーの知らせ方（スマホアプリでは、アプリを閉じていても、通知で知らせられる）。 */
  timerNotice?: TimerNotice;
  /** ［はかる］を押した。 */
  onTimerStart?: () => void;
  /** 知らせが遅れることがあるとき：スマホの設定を開く（時間どおりに知らせてよいかを決める画面）。 */
  onTimerExact?: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const awake = useWakeLock(true);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const recipes = cookRecipes(state, catalog, cook);
  const recipe = recipes.find((r) => r.dishId === cook.dishId) ?? recipes[0];
  const page = recipe ? pageOf(cook, recipe) : 0;
  const last = recipe ? lastPage(recipe) : 0;
  const go = (to: number) => recipe && onChange({ ...cook, dishId: recipe.dishId, pages: { ...cook.pages, [recipe.dishId]: to } });
  const open = (dishId: string) => onChange({ ...cook, dishId, pages: { ...cook.pages, [dishId]: cook.pages[dishId] ?? 0 } });

  // キーボードの左右でも進める（パソコン・タブレットのキーボード）。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
      if (e.key === 'ArrowRight' && page < last) go(page + 1);
      if (e.key === 'ArrowLeft' && page > 0) go(page - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const meal = cookMeal(state, cook.date);
  const others = cook.timers.filter((t) => !recipe || !sameTimer(t, { date: cook.date, dishId: recipe.dishId, step: page - 1 }));
  const timers = <CookTimers className="timers--cook" timers={others} onOpen={(t) => onChange(goToTimer(cook, t))} onStop={(t) => onChange(stopTimer(cook, t))} />;
  const head = (title: string) => (
    <header className="cook-head">
      <button type="button" className="back-btn" onClick={onClose}>
        <Icon name="back" size={20} />
        戻る
      </button>
      <h2 className="cook-title" id="cook-title" tabIndex={-1} ref={headingRef}>
        <NameText name={title} />
      </h2>
    </header>
  );

  if (!recipe) {
    return (
      <section className="cook" aria-labelledby="cook-title">
        {head('作り方')}
        <div className="cook-body">
          <p className="empty">{cook.date ? `${formatJa(cook.date)}の献立が変わったので、` : ''}見せられる作り方がありません。</p>
        </div>
        {timers}
      </section>
    );
  }

  const step = page >= 1 && page < last ? recipe.steps[page - 1] : null;
  const rest = recipes.filter((r) => r.dishId !== recipe.dishId && !isDone(cook, r));
  const next = rest[0];
  const canRecord = !!meal && meal.date <= state.today && (meal.status === 'planned' || meal.status === 'unconfirmed');

  return (
    <section className="cook" aria-labelledby="cook-title">
      {head(shortDishName(recipe.name))}
      {recipes.length > 1 ? (
        <ul className="cook-tabs" aria-label={cook.date ? `${formatJa(cook.date)}の料理` : '料理'}>
          {recipes.map((r) => {
            const done = isDone(cook, r);
            return (
              <li key={r.dishId}>
                <button type="button" className="cook-tab" aria-current={r.dishId === recipe.dishId ? 'true' : undefined} onClick={() => open(r.dishId)}>
                  {done ? (
                    <span className="cook-tab-done">
                      <Icon name="check" size={16} label="できあがり" />
                    </span>
                  ) : (
                    <Art name={artOf(state, catalog, r)[0] ?? null} size={26} />
                  )}
                  <span className="cook-tab-name">
                    <NameText name={shortDishName(r.name)} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {step ? (
        <div className="cook-prog">
          <p className="cook-count num" aria-hidden="true">
            <strong>{page}</strong> / {recipe.steps.length}
          </p>
          <span className="cook-segs" aria-hidden="true">
            {recipe.steps.map((_, i) => (
              <span key={i} className={cls(i + 1 < page && 'is-done', i + 1 === page && 'is-now')} />
            ))}
          </span>
        </div>
      ) : null}
      {/* 手順を進めたとき、読み上げで伝える（ボタンにフォーカスを置いたまま進めるように）。 */}
      <p className="sr-only" aria-live="polite">
        {step ? `手順${page}、全部で${recipe.steps.length}。${step.text}` : page === last ? `${shortDishName(recipe.name)}のできあがり` : ''}
      </p>
      <div className="cook-body" key={`${recipe.dishId}:${page}`}>
        {step ? (
          <StepPage
            step={step}
            fallbackArt={artOf(state, catalog, recipe)}
            next={recipe.steps[page]?.text ?? null}
            timer={
              step.minutes ? (
                <StepTimer
                  cook={cook}
                  recipe={recipe}
                  step={page - 1}
                  minutes={step.minutes}
                  notice={timerNotice}
                  onStart={onTimerStart}
                  onExact={onTimerExact}
                  onChange={onChange}
                />
              ) : null
            }
          />
        ) : page === 0 ? (
          <ReadyPage state={state} catalog={catalog} recipe={recipe} meal={meal} awake={awake} />
        ) : (
          <DonePage state={state} catalog={catalog} recipe={recipe} meal={meal} rest={rest.length} canRecord={canRecord} />
        )}
      </div>
      {timers}
      <footer className={cls('cook-foot', page === 0 && 'is-single')}>
        {page > 0 ? (
          <button type="button" className="cook-btn cook-btn--back" onClick={() => go(page - 1)}>
            前へ
          </button>
        ) : null}
        {page < last ? (
          <button type="button" className="cook-btn" onClick={() => go(page + 1)}>
            {page === last - 1 ? 'できた' : page === 0 ? '作りはじめる' : '次へ'}
          </button>
        ) : next ? (
          <button type="button" className="cook-btn cook-btn--name" onClick={() => open(next.dishId)}>
            <span className="cook-btn-key">つぎは</span>
            <NameText name={shortDishName(next.name)} />
          </button>
        ) : canRecord ? (
          <button type="button" className="cook-btn" onClick={() => onCooked(meal.date)}>
            作った
          </button>
        ) : (
          <button type="button" className="cook-btn" onClick={onClose}>
            とじる
          </button>
        )}
      </footer>
    </section>
  );
}

function artOf(state: AppState, catalog: Catalog, recipe: CookingRecipe): string[] {
  const dish = findDish(state, catalog, recipe.dishId);
  return dish ? dishArt(dish, catalog) : [];
}

/** 折り返してよい所を決めた文（大きな字で、言葉の途中で折れないように）。 */
function Phrases({ text }: { text: string }) {
  return phrases(text).map((p, i) => (
    <Fragment key={i}>
      {i > 0 ? <wbr /> : null}
      {p}
    </Fragment>
  ));
}

/** 量（「260g（約2/3缶）」）。入りきらないときは、かっこの前で折り返す。 */
function Amount({ text }: { text: string }) {
  return text.split(/(?=[（(])/).map((p, i) => (
    <Fragment key={i}>
      {i > 0 ? <wbr /> : null}
      <span className="amount-part">{p}</span>
    </Fragment>
  ));
}

/** 使うものがこの数からは、2列にそろえて並べる（1つずつ折り返して、縦に長くならないように）。 */
const MANY_USES = 5;

function StepPage({ step, fallbackArt, next, timer }: { step: CookingStep; fallbackArt: string[]; next: string | null; timer: React.ReactNode }) {
  const used = [...new Set(step.use.map((u) => ingredientArt(u.ingredientId)).filter((a): a is string => a !== null))].slice(0, 3);
  const size = step.text.length > 34 ? 'is-long' : step.text.length <= 14 ? 'is-short' : '';
  return (
    <>
      <div className={cls('cook-main', size)}>
        <ArtCluster names={used.length > 0 ? used : fallbackArt} size={112} className="cook-art" />
        {step.kids ? <span className="badge badge--kids">子どもの分</span> : null}
        <p className={cls('cook-text', size)}>
          <Phrases text={step.text} />
        </p>
        {step.use.length > 0 || step.water ? (
          <ul className={cls('cook-uses', step.use.length + (step.water ? 1 : 0) >= MANY_USES && 'is-many')} aria-label="この手順で使うもの">
            {step.use.map((u) => (
              <li key={u.ingredientId}>
                <Art name={ingredientArt(u.ingredientId)} size={30} />
                <span>
                  <NameText name={u.shortName} />{' '}
                  <span className="cook-use-n">
                    <strong className="num">
                      <Amount text={u.amount} />
                    </strong>
                    {u.part ? <span className="cook-part">（{u.part}）</span> : null}
                  </span>
                </span>
              </li>
            ))}
            {step.water ? (
              <li className="is-water">
                <span>
                  水{' '}
                  <span className="cook-use-n">
                    <strong className="num">{step.water}</strong>
                  </span>
                </span>
              </li>
            ) : null}
          </ul>
        ) : null}
        {step.tips.map((t) => (
          <p key={t} className="cook-tip">
            <span className="cook-tip-key">ヒント</span>
            <span>
              <Phrases text={t} />
            </span>
          </p>
        ))}
      </div>
      {timer}
      {next ? (
        <p className="cook-next">
          <span className="cook-next-key">つぎ</span>
          <span>
            <Phrases text={next} />
          </span>
        </p>
      ) : null}
    </>
  );
}

/** 動かしているタイマーの添え書き。 */
export const TIMER_HINT: Record<TimerNotice, string> = {
  app: '次の手順に進んでも、動き続けます。画面を開いているあいだ、時間になると音で知らせます。',
  late: '次の手順に進んでも、動き続けます。ほかのアプリを開いているあいだは、知らせが何分か遅れることがあります。',
  on: '次の手順に進んでも、動き続けます。ほかのアプリを開いていても、時間になると知らせます。',
};

function StepTimer({
  cook,
  recipe,
  step,
  minutes,
  notice,
  onStart,
  onExact,
  onChange,
}: {
  cook: CookSession;
  recipe: CookingRecipe;
  step: number;
  minutes: number;
  notice: TimerNotice;
  onStart?: () => void;
  onExact?: () => void;
  onChange: (next: CookSession) => void;
}) {
  const place = { date: cook.date, dishId: recipe.dishId, step };
  const timer: CookTimer | undefined = cook.timers.find((t) => sameTimer(t, place));
  const now = useNow(!!timer);
  const left = timer ? timer.endsAt - now : minutes * 60_000;
  const over = !!timer && left <= 0;
  return (
    <div className="cook-timer-wrap">
      <div className={cls('cook-timer', timer && 'is-on', over && 'is-over')} role="group" aria-label={timer ? `タイマー、${clockLabel(left)}` : `${minutes}分のタイマー`}>
        <Art name="timer" size={46} />
        <p className="cook-timer-text">
          <span className="cook-timer-key">{over ? overText(left) || 'タイマー' : timer ? 'のこり' : 'タイマー'}</span>
          <span className="cook-clock num">{over ? '時間です' : clockText(left)}</span>
        </p>
        {timer ? (
          <>
            <button type="button" className="timer-btn timer-btn--sub" onClick={() => onChange(extendTimer(cook, place, Date.now()))}>
              ＋1分
            </button>
            <button type="button" className="timer-btn" onClick={() => onChange(stopTimer(cook, place))}>
              止める
            </button>
          </>
        ) : (
          <button
            type="button"
            className="timer-btn"
            onClick={() => {
              // 音は、押した中で一度用意しておかないと、あとから鳴らせない（iPhone）。
              unlock();
              onChange(startTimer(cook, recipe, step, Date.now()));
              onStart?.();
            }}
          >
            はかる
          </button>
        )}
      </div>
      {timer && !over ? <p className="hint">{TIMER_HINT[notice]}</p> : null}
      {timer && !over && notice === 'late' && onExact ? (
        <button type="button" className="text-btn cook-timer-exact" onClick={onExact}>
          時間どおりに知らせる設定を開く
        </button>
      ) : null}
    </div>
  );
}

/** はじめのページ：人数分の材料をそろえる。 */
function ReadyPage({
  state,
  catalog,
  recipe,
  meal,
  awake,
}: {
  state: AppState;
  catalog: Catalog;
  recipe: CookingRecipe;
  meal: PlannedMeal | null;
  awake: boolean;
}) {
  const pantry = (a: RecipeAmount) => catalog.ingredientById.get(a.ingredientId)?.pantry ?? false;
  const foods = recipe.ingredients.filter((a) => !pantry(a));
  const basics = recipe.ingredients.filter(pantry);
  const members = state.household.members;
  const eaters = meal ? eatersOf(state, meal).length : members.filter((m) => m.ageBand !== 'infant').length;
  // 「いまある物で作る」で、材料を替えた料理：何を、何のかわりに使うか（分量と手順は、もう替えた材料で出ている）。
  const swapped = swapSentences(
    (recipe.swaps ?? []).flatMap((x) => (x.to ? [{ name: x.to, insteadOf: x.from }] : [])),
    (recipe.swaps ?? []).filter((x) => !x.to).map((x) => x.from),
  ).join('');
  return (
    <div className="cook-ready">
      <div className="cook-ready-head">
        <ArtCluster names={artOf(state, catalog, recipe)} size={84} />
        <div>
          <p className="cook-ready-title">材料をそろえましょう</p>
          <p className="cook-ready-meta num">
            {servingsLabel(recipe.servings, eaters)}・{recipe.minutes}分くらい
          </p>
        </div>
      </div>
      <Warnings lines={meal ? meal.warnings : dishWarnings(state, catalog, recipe.dishId)} />
      {swapped ? <p className="cook-swap">{swapped}</p> : null}
      <Amounts title="材料" items={foods} />
      <Amounts title="調味料など" items={basics} />
      {recipe.steps.length === 0 ? <p className="hint">この料理の手順は、まだありません。家の作り方で作ってください。</p> : null}
      {hasPartialServings(members) ? <p className="hint">{SERVINGS_NOTE}</p> : null}
      {awake && recipe.steps.length > 0 ? <p className="hint">料理モードのあいだは、画面が自動で消えないようにしています。</p> : null}
    </div>
  );
}

function Amounts({ title, items }: { title: string; items: RecipeAmount[] }) {
  if (items.length === 0) return null;
  return (
    <section className="amounts">
      <h3 className="amounts-title">{title}</h3>
      <ul>
        {items.map((a) => (
          <li key={a.ingredientId}>
            <span className="amounts-art">
              <Art name={ingredientArt(a.ingredientId)} size={34} />
            </span>
            <span className="amounts-name">
              <NameText name={a.name} />
            </span>
            <span className="amounts-n num">
              <Amount text={a.amount} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 最後のページ：できあがり。ほかの料理が残っていれば、つぎの料理へ。 */
function DonePage({
  state,
  catalog,
  recipe,
  meal,
  rest,
  canRecord,
}: {
  state: AppState;
  catalog: Catalog;
  recipe: CookingRecipe;
  meal: PlannedMeal | null;
  /** まだできていない、ほかの料理の数。 */
  rest: number;
  canRecord: boolean;
}) {
  return (
    <div className="cook-main cook-main--done">
      <ArtCluster names={artOf(state, catalog, recipe)} size={150} className="cook-art" />
      <p className="cook-text">できあがり</p>
      <p className="cook-done-note">
        {rest > 0
          ? `あと${rest}品あります。下のボタンで、つぎの料理に進めます。`
          : canRecord
            ? `［作った］を押すと、${meal?.date === state.today ? '今日' : '献立'}の記録に残ります。`
            : meal?.status === 'cooked'
              ? 'この日は、作った記録があります。'
              : meal
                ? `${formatJa(meal.date)}の献立です。当日に［作った］を押せます。`
                : '献立に入れると、買い物リストにも材料が入ります。'}
      </p>
    </div>
  );
}
