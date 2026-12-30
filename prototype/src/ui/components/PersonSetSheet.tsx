// 本人の設定：目的・からだ・時間・アレルギー。絵とつまみで選び、1日のカロリーとごはんの量が、いつも下に出る。
// はじめての人は、4つを順に選ぶ（［つぎへ］）。あとから直すときは、どの札でも［決める］。
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { AgeBand, AllergenId, AppState, Body, Care, Catalog, EatHours, Exclusion, Goal, Member } from '../../engine';
import {
  ACTIVITIES,
  CARES,
  EAT_HOURS,
  GOALS,
  SEXES,
  backNote,
  bandAt,
  bodyRangeOf,
  canCare,
  eatHourChoices,
  firstBody,
  firstWindow,
  fitBody,
  fitWindow,
  goalChoices,
  hidesNumbers,
  needsCheck,
  platingOn,
  targetOf,
  usualRice,
  usualSize,
  wasChecked,
  weightRange,
} from '../../engine';
import { ACTIVITY_LABEL, CARE_LABEL, GOAL_ART, GOAL_LABEL, SET_TABS, SEX_LABEL, allergenArt, allergenShort, guessSex, hourText } from '../personal';
import type { Mark, SetTab } from '../personal';
import { arcPath, hourAngle, pointAt } from '../arc';
import { artUrl } from '../art';
import { cls, stripMeal } from '../lib';
import { Art } from './Art';
import { CheckPanel } from './CheckPanel';
import { RadioSeg, SEVERE_NOTE, withAgeBand } from './Forms';
import { Icon } from './Icon';
import { Sheet, toSheetTop } from './Sheet';
import { PlusMinus, Slider } from './Slider';
import { Who } from './Who';

/** その目的・食べる時間を選べないわけ（押したときの、ひとこと）。 */
function whyNot(body: Body): string {
  if (body.age < 18) return '18歳から選べます';
  if (body.care) return '妊娠・授乳中は選べません';
  return 'いまの体重では選べません';
}

export function PersonSetSheet({
  state,
  catalog,
  member,
  mark,
  live,
  tab,
  onTab,
  onAllergy,
  onDone,
  onToast,
  onBack,
}: {
  state: AppState;
  catalog: Catalog;
  member: Member;
  mark: Mark;
  /** 本番の版か（重いアレルギーの注意の言い方）。 */
  live: boolean;
  tab: SetTab;
  onTab: (tab: SetTab) => void;
  /** アレルギーを押すたびに（［決める］を押さずに離れても、足した物が消えないように、App が覚えておく）。 */
  onAllergy: (value: Exclusion[]) => void;
  /** note：選べなくなった目的・時間を戻したときの、ひとこと。ended：そのために、目的が変わったか。 */
  onDone: (next: Member, note: string, ended: boolean) => void;
  onToast: (text: string) => void;
  onBack: () => void;
}) {
  const saved = member.body;
  const guess = guessSex(member.nickname);
  const [sexKnown, setSexKnown] = useState(!!saved || guess !== null);
  const [body, setBody] = useState<Body>(() => saved ?? (firstBody(member.ageBand, guess ?? 'female', state.today) as Body));
  /** 自分で動かした値（まだ動かしていない身長・体重は、年齢と性別の平均の位置に置く）。 */
  const touched = useRef({ size: !!saved });
  const [exclusions, setExclusions] = useState<Exclusion[]>(member.exclusions);
  /** 「はじめる前に」に答えたあとで入れる、目的か時間。 */
  const [asking, setAsking] = useState<Body | null>(null);

  const adult = body.age >= 18;
  const tabs = SET_TABS.filter((t) => adult || t.id === 'body' || t.id === 'allergy');
  const shown = tabs.some((t) => t.id === tab) ? tab : 'body';
  const at = tabs.findIndex((t) => t.id === shown);
  const last = at === tabs.length - 1;
  // 札を替えたら、いちばん上から見せる。
  const top = useRef<HTMLDivElement>(null);
  /** からだの札（身長・体重）を見たか。 */
  const seen = useRef(false);
  useEffect(() => {
    toSheetTop(top.current);
    if (shown === 'body') seen.current = true;
  }, [shown]);

  // 年齢を動かして、幼児・小学生・中高生・大人の区分を出たら、区分も合わせる。
  const band = bandAt(body.age, member.ageBand);
  // 選べない目的・時間（体重を動かしたあとなど）は、いまのままで計算する。もとの体重に戻せば、選んだ目的も戻る。
  const fitted = fitBody(body, band) ?? body;
  const set = (patch: Partial<Body>) => setBody((cur) => ({ ...cur, ...patch }));
  const setSized = (patch: Partial<Pick<Body, 'sex' | 'age'>>) =>
    setBody((cur) => {
      const next = { ...cur, ...patch, ...(patch.age !== undefined && patch.age !== cur.age ? { ageOn: state.today } : {}) };
      return touched.current.size ? next : { ...next, ...usualSize(next.age, next.sex) };
    });
  /** 食べる量・回数を減らす物や筋トレを、はじめて選んだとき：持病などを1度だけ確かめる。 */
  const choose = (next: Body) => {
    if (needsCheck(next) && !wasChecked(body) && !(saved && wasChecked(saved))) setAsking(next);
    else setBody(next);
  };

  const draft: Member = { ...(band === member.ageBand || band === 'adult' ? { ...member, ageBand: band } : { ...member, ...withAgeBand(member, band) }), body: fitted, exclusions };
  const done = () => {
    if (!sexKnown) {
      onTab('body');
      onToast('女性か男性を選んでください');
      return;
    }
    // 育つ人の身長・体重を見てもらった日を、控えておく（半年たったら、また見てもらう）。
    const done: Member = !adult && seen.current ? { ...draft, body: { ...fitted, sizeOn: state.today } } : draft;
    onDone(done, backNote(body, fitted), body.goal !== fitted.goal);
  };

  return (
    <Sheet
      id="person-set"
      title={member.nickname}
      onBack={onBack}
      head={
        <span className="set-head" aria-hidden="true">
          <Who mark={mark} size={30} />
          {member.nickname}
        </span>
      }
      over={
        asking ? (
          <CheckPanel
            onClose={() => setAsking(null)}
            onStop={() => setAsking(null)}
            onGo={() => {
              setBody({ ...asking, checked: true });
              setAsking(null);
            }}
          />
        ) : null
      }
      footer={
        <div className="set-foot">
          <p className="set-sum num" aria-live="polite">
            {hidesNumbers(fitted) ? null : (
              <span className="set-kcal">
                <b>{sexKnown ? targetOf(fitted).toLocaleString('ja-JP') : '−'}</b>kcal
              </span>
            )}
            <span className="set-rice">
              <Art name="rice" size={30} />
              <span className="sr-only">今夜のごはん</span>
              <b>{sexKnown ? riceOf(state, catalog, draft) : '−'}</b>g
            </span>
          </p>
          {saved || last ? (
            <button type="button" className="btn btn--primary btn--big" onClick={done}>
              決める
            </button>
          ) : (
            <button type="button" className="btn btn--primary btn--big" onClick={() => onTab(tabs[at + 1].id)}>
              つぎへ
            </button>
          )}
        </div>
      }
    >
      <div className="set-tabs" role="group" aria-label="設定" ref={top}>
        {tabs.map((t) => (
          <button key={t.id} type="button" className="set-tab" aria-pressed={t.id === shown} onClick={() => onTab(t.id)}>
            <Art name={t.art} size={34} />
            {t.label}
          </button>
        ))}
      </div>

      {shown === 'goal' ? (
        <GoalTiles body={fitted} onPick={(goal) => choose({ ...body, goal })} onBlocked={() => onToast(whyNot(fitted))} />
      ) : shown === 'body' ? (
        <BodyFields
          band={band}
          body={fitted}
          sexKnown={sexKnown}
          onSex={(sex) => {
            setSexKnown(true);
            setSized({ sex });
          }}
          onAge={(age) => setSized({ age })}
          onSize={(patch) => {
            touched.current.size = true;
            set(patch);
          }}
          onActivity={(activity) => set({ activity })}
          onCare={(care) => {
            const { care: _, ...rest } = body;
            setBody(care ? { ...rest, care } : rest);
          }}
        />
      ) : shown === 'time' ? (
        <TimeFields
          body={fitted}
          onPick={(window) => {
            const { window: _, ...rest } = body;
            choose(window ? { ...rest, window } : rest);
          }}
          onMove={(start) => fitted.window && set({ window: fitWindow(fitted, { ...fitted.window, start }) })}
          onBlocked={() => onToast(fitted.age >= 65 && eatHourChoices(fitted).length > 0 ? '65歳からは12時間だけです' : whyNot(fitted))}
        />
      ) : (
        <AllergyTiles
          catalog={catalog}
          value={exclusions}
          onChange={(next) => {
            setExclusions(next);
            onAllergy(next);
          }}
          live={live}
        />
      )}
    </Sheet>
  );
}

/** 今夜のごはんの量（献立がない日・めんの日は、ふつうの日の量）。 */
function riceOf(state: AppState, catalog: Catalog, member: Member): number {
  const meal = stripMeal(state);
  const members = state.household.members.map((m) => (m.id === member.id ? member : m));
  const plating = meal && platingOn({ ...state, household: { ...state.household, members } }, catalog, meal);
  return plating?.plates.find((p) => p.member.id === member.id)?.rice ?? usualRice(member.body as Body);
}

// ---------------------------------------------------------------------------
// 目的
// ---------------------------------------------------------------------------

function GoalTiles({ body, onPick, onBlocked }: { body: Body; onPick: (goal: Goal) => void; onBlocked: () => void }) {
  const ok = goalChoices(body);
  return (
    <div className="goals" role="radiogroup" aria-label="目的">
      {GOALS.map((g) => {
        const on = body.goal === g;
        const blocked = !ok.includes(g);
        return (
          <button key={g} type="button" role="radio" aria-checked={on} aria-disabled={blocked} className={cls('goal', on && 'is-on')} onClick={() => (blocked ? onBlocked() : onPick(g))}>
            <Art name={GOAL_ART[g]} size={104} />
            {GOAL_LABEL[g]}
            {on ? <TickMark /> : null}
          </button>
        );
      })}
    </div>
  );
}

const TickMark = () => (
  <span className="goal-tick" aria-hidden="true">
    <Icon name="check" size={16} />
  </span>
);

// ---------------------------------------------------------------------------
// からだ
// ---------------------------------------------------------------------------

/** 選べる年齢。つまみは、18歳より下と大人で分ける（全部を1本にすると、1歳ずつ選びにくい）。境目は、［−］［＋］でまたぐ。 */
const AGES = [1, 99] as const;
const CHILD_AGES = [1, 17] as const;
const ADULT_AGES = [18, 99] as const;

/** 座る・歩く・よく動く（56px の箱に、線で描いた人）。 */
const FIGURE: Record<Body['activity'], string> = {
  low: 'M20 12.5a4.5 4.5 0 1 0 .01 0M20 22v13h12v13M12 20v22h9M12 42v7',
  normal: 'M27 8a4.5 4.5 0 1 0 .01 0M26 18l-3 14 7 7 2 12M23 32l-4 9-6 8M26 20l-8 5-2 8M27 21l6 6 6 1',
  high: 'M35 7a4.5 4.5 0 1 0 .01 0M31 17L23 30l9 6-3 12M23 30l-5 7-10 1M31 17l-10 0-5 7M32 20l5 7 8-2',
};

function BodyFields({
  band,
  body,
  sexKnown,
  onSex,
  onAge,
  onSize,
  onActivity,
  onCare,
}: {
  band: AgeBand;
  body: Body;
  sexKnown: boolean;
  onSex: (sex: Body['sex']) => void;
  onAge: (age: number) => void;
  onSize: (patch: Partial<Pick<Body, 'heightCm' | 'weightKg'>>) => void;
  onActivity: (a: Body['activity']) => void;
  onCare: (care: Care | null) => void;
}) {
  const range = bodyRangeOf(band);
  if (!range) return null;
  const zone = weightRange(body);
  // 体重のつまみは、身長に合った範囲だけにする（広すぎると、選びにくい）。範囲の外は、［−］［＋］で選べる。
  const m2 = (body.heightCm / 100) ** 2;
  const kgFrom = Math.max(range.weight[0], Math.min(body.weightKg, Math.floor(m2 * (body.age < 18 ? 11 : 15))));
  const kgTo = Math.min(range.weight[1], Math.max(body.weightKg, Math.ceil(m2 * (body.age < 18 ? 30 : 38))));
  return (
    <>
      <RadioSeg name="body-sex" label="女性か男性" even value={sexKnown ? body.sex : null} options={SEXES.map((s) => ({ value: s, label: SEX_LABEL[s] }))} onChange={onSex} />
      <Amount label="年齢" unit="歳" value={body.age} range={AGES} slide={body.age < 18 ? CHILD_AGES : ADULT_AGES} step={1} onChange={onAge} />
      <Amount label="身長" unit="cm" value={body.heightCm} range={range.height} step={1} onChange={(heightCm) => onSize({ heightCm })} />
      <Amount label="体重" unit="kg" value={body.weightKg} range={range.weight} slide={[kgFrom, kgTo]} step={0.5} digits={1} zone={zone} onChange={(weightKg) => onSize({ weightKg })} />
      <div className="acts" role="radiogroup" aria-label="動く量">
        {ACTIVITIES.map((a) => (
          <button key={a} type="button" role="radio" aria-checked={body.activity === a} className={cls('act', body.activity === a && 'is-on')} onClick={() => onActivity(a)}>
            <svg viewBox="0 0 56 56" aria-hidden="true" focusable="false">
              <path d={FIGURE[a]} />
            </svg>
            {ACTIVITY_LABEL[a]}
          </button>
        ))}
      </div>
      {canCare(body) ? (
        <div className="care">
          <button type="button" className="chip" aria-pressed={!!body.care} onClick={() => onCare(body.care ? null : 'early')}>
            妊娠・授乳
          </button>
          {body.care ? <RadioSeg name="body-care" label="妊娠・授乳の時期" even value={body.care} options={CARES.map((c) => ({ value: c, label: CARE_LABEL[c] }))} onChange={onCare} /> : null}
        </div>
      ) : null}
    </>
  );
}

function Amount({
  label,
  unit,
  value,
  range,
  slide = range,
  step,
  digits = 0,
  zone,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  /** 選べる範囲。 */
  range: readonly [number, number];
  /** つまみの範囲（なければ、選べる範囲と同じ）。 */
  slide?: readonly [number, number];
  step: number;
  digits?: number;
  zone?: readonly [number, number] | null;
  onChange: (value: number) => void;
}) {
  const text = value.toFixed(digits);
  return (
    <div className="amount">
      <PlusMinus label={label} value={value} min={range[0]} max={range[1]} step={digits ? 0.1 : step} onChange={onChange}>
        <span className="amount-name">{label}</span>
        <b className="num">{text}</b>
        <small>{unit}</small>
      </PlusMinus>
      <Slider label={label} text={`${text}${unit}`} value={value} min={slide[0]} max={slide[1]} step={step} zone={zone} onInput={onChange} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 食べる時間
// ---------------------------------------------------------------------------

const DIAL = 150;
const DIAL_R = 122;

function TimeFields({ body, onPick, onMove, onBlocked }: { body: Body; onPick: (window: Body['window'] | null) => void; onMove: (start: number) => void; onBlocked: () => void }) {
  const ok = eatHourChoices(body);
  const w = body.window;
  return (
    <>
      <div className="hours" role="radiogroup" aria-label="食べる時間の長さ">
        <button type="button" role="radio" aria-checked={!w} className={cls('hour', !w && 'is-on')} onClick={() => onPick(null)}>
          なし
        </button>
        {EAT_HOURS.map((h: EatHours) => (
          <button
            key={h}
            type="button"
            role="radio"
            aria-checked={w?.hours === h}
            aria-disabled={!ok.includes(h)}
            className={cls('hour', w?.hours === h && 'is-on')}
            onClick={() => (ok.includes(h) ? onPick(w?.hours === h ? w : firstWindow(h)) : onBlocked())}
          >
            {h}時間
          </button>
        ))}
      </div>
      <Dial start={w?.start ?? null} hours={w?.hours ?? 0} onMove={onMove} />
      {w ? <Slider label="食べはじめ" text={`${hourText(w.start)}から${hourText(w.start + w.hours)}まで`} value={w.start} min={19 - w.hours} max={22 - w.hours} step={1} onInput={onMove} /> : null}
    </>
  );
}

/**
 * 指で触れたら、離すまで画面を送らない。止めないと、指の動きが画面の送りに取られて、帯が付いてこない。
 * CSS の touch-action は、SVG の中の形には効かない（Chrome）。React の onTouchStart では止められない（passive で聞いている）ので、じかに聞く。
 */
function holdPage(el: SVGPathElement | null) {
  if (!el) return undefined;
  const hold = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
  };
  el.addEventListener('touchstart', hold, { passive: false });
  return () => el.removeEventListener('touchstart', hold);
}

/** 24時間の時計（昼の12時が上）。緑の帯をなぞると、時間帯ごと動く。 */
function Dial({ start, hours, onMove }: { start: number | null; hours: number; onMove: (start: number) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  /** つかんだときの、指の角度と、はじまりの時刻。 */
  const grab = useRef<{ angle: number; start: number } | null>(null);
  const angleOf = (e: ReactPointerEvent) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return 0;
    return (Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180) / Math.PI;
  };
  const down = (e: ReactPointerEvent<SVGPathElement>) => {
    if (start === null) return;
    grab.current = { angle: angleOf(e), start };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e: ReactPointerEvent<SVGPathElement>) => {
    if (!grab.current) return;
    let turn = angleOf(e) - grab.current.angle;
    if (turn > 180) turn -= 360;
    if (turn < -180) turn += 360;
    const next = Math.round(grab.current.start + turn / 15);
    if (next !== start) onMove(next);
  };
  const up = () => {
    grab.current = null;
  };
  const from = start === null ? 0 : hourAngle(start);
  const to = from + hours * 15;
  return (
    <div className={cls('dial', start === null && 'is-off')}>
      <svg ref={svg} viewBox="0 0 300 300" aria-hidden="true" focusable="false">
        <circle className="dial-rest" cx={DIAL} cy={DIAL} r={DIAL_R} />
        {Array.from({ length: 24 }, (_, i) => {
          const a = pointAt(DIAL, DIAL, 100, i * 15);
          const b = pointAt(DIAL, DIAL, i % 6 ? 95 : 90, i * 15);
          return <path key={i} className={cls('dial-tick', i % 6 === 0 && 'is-big')} d={`M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`} />;
        })}
        <image href={artUrl('sun')} x="130" y="50" width="40" height="40" />
        <image href={artUrl('moon')} x="130" y="210" width="40" height="40" />
        {start === null ? null : (
          <>
            {[from, to].map((a, i) => {
              const [x, y] = pointAt(DIAL, DIAL, DIAL_R, a);
              return <circle key={i} className="dial-end" cx={x.toFixed(2)} cy={y.toFixed(2)} r="17" />;
            })}
            <path className="dial-window" d={arcPath(DIAL, DIAL, DIAL_R, from, to)} />
            {[from, to].map((a, i) => {
              const [x, y] = pointAt(DIAL, DIAL, DIAL_R, a);
              return <circle key={i} className="dial-knob" cx={x.toFixed(2)} cy={y.toFixed(2)} r="13" />;
            })}
            <path ref={holdPage} className="dial-grab" d={arcPath(DIAL, DIAL, DIAL_R, from, to)} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          </>
        )}
      </svg>
      {start === null ? null : (
        <p className="dial-text num" aria-hidden="true">
          <b>{hourText(start)}</b>
          <b>{hourText(start + hours)}</b>
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// アレルギー
// ---------------------------------------------------------------------------

/** 29品目の札。押すと除外、もう一度押すと戻す。重い人は［重い］も押す（いっしょに作る料理からも外す）。 */
function AllergyTiles({ catalog, value, onChange, live }: { catalog: Catalog; value: Exclusion[]; onChange: (next: Exclusion[]) => void; live: boolean }) {
  const find = (id: AllergenId) => value.find((e): e is Extract<Exclusion, { type: 'allergen' }> => e.type === 'allergen' && e.id === id);
  const severe = value.some((e) => e.type === 'allergen' && e.severe);
  return (
    <>
      {severe ? (
        <p className="warn-inline">
          <Icon name="alert" size={15} />
          {SEVERE_NOTE[live ? 'pwa' : 'web']}
        </p>
      ) : null}
      <ul className="allergens">
        {catalog.allergens.map((a) => {
          const on = find(a.id);
          return (
            <li key={a.id} className={cls('allergen', on && 'is-on')}>
              <button
                type="button"
                className="allergen-btn"
                aria-pressed={!!on}
                aria-label={a.name}
                onClick={() => onChange(on ? value.filter((e) => e !== on) : [...value, { type: 'allergen', id: a.id }])}
              >
                <Art name={allergenArt(a.id)} size={48} />
                {allergenShort(a)}
                {on ? (
                  <span className="allergen-x">
                    <Icon name="close" size={13} />
                  </span>
                ) : null}
              </button>
              {on ? (
                <button
                  type="button"
                  className="severe"
                  aria-pressed={!!on.severe}
                  aria-label={`${a.name}：重い（アナフィラキシーの経験など）`}
                  onClick={() => onChange(value.map((e) => (e === on ? (on.severe ? { type: 'allergen', id: a.id } : { ...on, severe: true }) : e)))}
                >
                  重い
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
