// 本人の画面：今日の輪（食べた分と、このあとの分）、4つの食事、とれた栄養、今夜のごはんの量、体重。
// 数字と絵だけで分かるようにして、説明の文は置かない。食べすぎた日も、赤くしたり、責めたりしない。
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { AppState, Body, Care, Catalog, EatSlot, ISODate, Member, PersonDay, SlotDay } from '../../engine';
import { CARES, addDays, askOf, formatJa, hidesNumbers, personDay, usualRice, weekStartOf, zonesOf } from '../../engine';
import { ASK_NOTE, CARE_LABEL, CARE_NOW, GOAL_ART, GOAL_LABEL, SLOT_LABEL, TIME_ART, hourText, kcalText, kgText, peopleOf, ringOf, slotArt, slotNames } from '../personal';
import type { SetTab } from '../personal';
import { cls } from '../lib';
import { ringDash } from '../arc';
import { Art, ArtCluster } from './Art';
import { CheckPanel } from './CheckPanel';
import { DayRing, isOpen } from './DayRing';
import { FoodPanel } from './FoodPanel';
import { Icon } from './Icon';
import { PeopleHead } from './PeopleHead';
import { Sheet } from './Sheet';
import { Slider } from './Slider';
import { WeightPanel } from './WeightPanel';

const DAY_NAMES = ['月', '火', '水', '木', '金', '土', '日'];

export function PersonSheet({
  state,
  catalog,
  member,
  hour,
  onPick,
  onSet,
  onPlate,
  onBody,
  onBack,
}: {
  state: AppState;
  catalog: Catalog;
  member: Member & { body: Body };
  /** いまの日本の時刻（0〜24）。 */
  hour: number;
  onPick: (id: string) => void;
  onSet: (tab?: SetTab) => void;
  onPlate: () => void;
  /** ended：目的をやめたか（選び直したのではないので、買ってある献立はそのままにする）。 */
  onBody: (next: Body, ended?: boolean) => void;
  onBack: () => void;
}) {
  const { body } = member;
  /** しばらくたったので、確かめてほしいこと。 */
  const ask = askOf(body, state.today);
  const [later, setLater] = useState(false);
  const [picked, setPicked] = useState<ISODate>(state.today);
  // 次の日になったら、今日に戻る（先の日は見せない）。
  const date = picked < weekStartOf(state.today) || picked > state.today ? state.today : picked;
  const today = date === state.today;
  const [panel, setPanel] = useState<EatSlot | 'weight' | null>(null);
  const people = useMemo(() => peopleOf(state, catalog, hour), [state, catalog, hour]);
  const day = personDay(state, catalog, member, date, hour);
  const numbers = !hidesNumbers(body);
  const now = today ? hour : null;
  /** 数字を出さない人の、輪のまんなかの絵：その日の夕食（なければ、定食の絵）。 */
  const dinner = slotArt(day.slots.find((s) => s.slot === 'dinner') ?? { foods: [], dishes: [] }, catalog);
  const save = (b: Body) => {
    setPanel(null);
    onBody(b);
  };
  // 時期の札は、押すと消えるので、フォーカスを、いまの時期の名前へ移す（なくなったら、見出しへ）。
  const stage = useRef<HTMLDivElement>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (!answered.current) return;
    answered.current = false;
    const to = stage.current?.querySelector<HTMLElement>('.care-now') ?? stage.current?.closest('.sheet')?.querySelector<HTMLElement>('.sheet-title');
    to?.focus({ preventScroll: true });
  }, [ask]);

  return (
    <Sheet
      id="person"
      title={member.nickname}
      onBack={onBack}
      head={<PeopleHead people={people} active={member.id} onPick={onPick} onSet={() => onSet()} />}
      over={
        panel === 'weight' ? (
          <WeightPanel member={member} date={state.today} onSave={save} onClose={() => setPanel(null)} />
        ) : panel ? (
          <FoodPanel key={`${date}-${panel}`} state={state} catalog={catalog} member={member} slot={panel} date={date} hour={hour} numbers={numbers} onSave={save} onClose={() => setPanel(null)} />
        ) : ask === 'check' && !later ? (
          // 前の版で、確かめずに選んだ人。閉じたら、次に開いたときにまた聞く。
          <CheckPanel onClose={() => setLater(true)} onStop={() => onBody({ ...body, goal: 'keep' }, true)} onGo={() => onBody({ ...body, checked: true })} />
        ) : null
      }
    >
      <Days state={state} catalog={catalog} member={member} hour={hour} date={date} onPick={setPicked} />

      {ask === 'care' ? (
        <CareAsk
          onPick={(care) => {
            answered.current = true;
            const { care: _, careOn: __, ...rest } = body;
            onBody(care ? { ...rest, care, careOn: state.today } : rest);
          }}
        />
      ) : null}

      <div className="stage" ref={stage}>
        <button
          type="button"
          className="side side--left"
          aria-label={`${numbers ? `体重 ${kgText(body.weightKg)}kg` : '体重'}${ask === 'size' ? `、${ASK_NOTE}` : ''}`}
          onClick={() => (numbers ? setPanel('weight') : onSet('body'))}
        >
          <span className="side-art">
            <Art name="scale" size={52} />
            {ask === 'size' ? <span className="ask-dot" /> : null}
          </span>
          {numbers ? (
            <span className="num">
              <b>{kgText(body.weightKg)}</b>kg
            </span>
          ) : null}
        </button>
        <DayRing ring={ringOf(day)} window={body.window} hour={now}>
          {numbers ? (
            <>
              <b className="day-now num">
                <span className="sr-only">食べた分 </span>
                {kcalText(day.eaten.kcal)}
              </b>
              <span className="day-of num">
                <span className="sr-only">めやす</span>/ {kcalText(day.target)} kcal
              </span>
            </>
          ) : (
            <>
              <span className="sr-only">めやすの{Math.round(ringOf(day).eaten * 100)}%を食べました</span>
              <ArtCluster names={dinner.length > 0 ? dinner : ['dinner']} size={body.window ? 72 : 96} />
            </>
          )}
          {body.window && now !== null ? <TimePill open={isOpen(body.window, now)} from={body.window.start} to={body.window.start + body.window.hours} /> : null}
        </DayRing>
        {body.age >= 18 ? (
          <button type="button" className="side side--right" onClick={() => onSet('goal')}>
            <Art name={GOAL_ART[body.goal]} size={52} />
            <span>{GOAL_LABEL[body.goal]}</span>
          </button>
        ) : null}
        {body.care ? (
          <button type="button" className="care-now" onClick={() => onSet('body')}>
            {CARE_NOW[body.care]}
          </button>
        ) : null}
        {body.age >= 18 ? (
          <button
            type="button"
            className="icon-btn side-eye"
            aria-label="数字を出す"
            aria-pressed={numbers}
            onClick={() => {
              const { quiet, ...rest } = body;
              onBody(quiet ? rest : { ...rest, quiet: true });
            }}
          >
            <Icon name={numbers ? 'eye' : 'eyeOff'} size={20} />
          </button>
        ) : null}
      </div>

      <ul className="slots">
        {day.slots.map((s) => (
          <li key={s.slot}>
            <SlotTile slot={s} catalog={catalog} numbers={numbers} onOpen={() => setPanel(s.slot)} />
          </li>
        ))}
      </ul>

      <Bars day={day} body={body} numbers={numbers} />

      {today && day.plate ? <RiceCard key={member.id} day={day} body={body} catalog={catalog} onBody={onBody} onPlate={onPlate} /> : null}
    </Sheet>
  );
}

/** 今週の7日。押すと、その日の輪を見せる（まだ来ていない日と、使い始める前の日は押せない）。 */
function Days({ state, catalog, member, hour, date, onPick }: { state: AppState; catalog: Catalog; member: Member & { body: Body }; hour: number; date: ISODate; onPick: (date: ISODate) => void }) {
  const monday = weekStartOf(state.today);
  const days = useMemo(
    () =>
      DAY_NAMES.map((name, i) => {
        const d = addDays(monday, i);
        const known = d === state.today || (d < state.today && (d >= member.body.ageOn || !!member.body.log?.[d]));
        return { name, date: d, ring: known ? ringOf(personDay(state, catalog, member, d, hour)) : null };
      }),
    [state, catalog, member, hour, monday],
  );
  return (
    <div className="week-rings" role="group" aria-label="今週">
      {days.map((d) => (
        <button
          key={d.date}
          type="button"
          className={cls('day-dot', d.date === date && 'is-on', d.date === state.today && 'is-today')}
          aria-label={formatJa(d.date)}
          aria-pressed={d.date === date}
          disabled={!d.ring}
          onClick={() => onPick(d.date)}
        >
          <svg viewBox="0 0 36 36" aria-hidden="true" focusable="false">
            <circle className="ring-rest" cx="18" cy="18" r="15.5" />
            {d.ring && d.ring.eaten > 0 ? <circle className="ring-eaten" cx="18" cy="18" r="15.5" {...ringDash(d.ring.eaten, 15.5, 3.4)} /> : null}
          </svg>
          <span>{d.name}</span>
        </button>
      ))}
    </div>
  );
}

/** いまの時期（妊娠・授乳の人に、しばらくたつごとに聞く）。押せば、すぐに直る。 */
function CareAsk({ onPick }: { onPick: (care: Care | null) => void }) {
  return (
    <div className="care-ask" role="group" aria-labelledby="care-ask">
      <b id="care-ask">いまの時期</b>
      <div className="seg">
        {CARES.map((c) => (
          <button key={c} type="button" className="seg-btn" onClick={() => onPick(c)}>
            {CARE_LABEL[c]}
          </button>
        ))}
        <button type="button" className="seg-btn" onClick={() => onPick(null)}>
          なし
        </button>
      </div>
    </div>
  );
}

/** 食べる時間：中なら、いつまで（太陽）。外なら、いつから（月）。 */
function TimePill({ open, from, to }: { open: boolean; from: number; to: number }) {
  return (
    <span className="time-pill num">
      <Art name={open ? TIME_ART.day : TIME_ART.night} size={18} />
      {open ? `${hourText(to)}まで` : `${hourText(from)}から`}
    </span>
  );
}

function SlotTile({ slot, catalog, numbers, onOpen }: { slot: SlotDay; catalog: Catalog; numbers: boolean; onOpen: () => void }) {
  const art = slotArt(slot, catalog);
  const some = slot.kind === 'plan' || slot.kind === 'pick';
  const kcal = numbers && some ? `、${kcalText(slot.nutrients.kcal)}kcal` : '';
  return (
    <button
      type="button"
      className={cls('slot', some && !slot.done && 'is-ahead', !some && `is-${slot.kind}`)}
      aria-label={`${SLOT_LABEL[slot.slot]}、${slotNames(slot, catalog)}${kcal}`}
      onClick={onOpen}
    >
      <span className="slot-art">
        {some ? <ArtCluster names={art} size={50} /> : slot.kind === 'off' ? <Art name={TIME_ART.night} size={40} /> : slot.kind === 'none' ? <span className="empty-plate" /> : <Icon name="plus" size={22} />}
      </span>
      <span className="slot-name">{SLOT_LABEL[slot.slot]}</span>
      {numbers ? <b className="num">{some ? kcalText(slot.nutrients.kcal) : '−'}</b> : null}
    </button>
  );
}

type BarKey = 'protein' | 'fat' | 'carb' | 'veg' | 'salt' | 'fiber';
const BAR_LABEL: Record<BarKey, string> = { protein: 'たんぱく質', fat: '脂質', carb: '炭水化物', veg: '野菜', salt: '塩分', fiber: '食物繊維' };

/** とれた栄養。緑の線が、ちょうどよい範囲。濃い色が食べた分、うすい色がこのあとの分。 */
function Bars({ day, body, numbers }: { day: PersonDay; body: Body; numbers: boolean }) {
  const zones = zonesOf(body);
  const keys: BarKey[] = body.goal === 'health' ? ['veg', 'salt', 'fiber'] : ['protein', 'fat', 'carb'];
  return (
    <ul className="bars">
      {keys.map((key) => {
        const zone = zones[key];
        const eaten = day.eaten[key];
        const full = zone.to === undefined ? zone.from * 1.6 : zone.to * 1.3;
        const at = (g: number) => `${(Math.min(1, g / full) * 100).toFixed(1)}%`;
        const text = (g: number) => (key === 'salt' ? g.toFixed(1) : String(Math.round(g)));
        return (
          <li key={key} className="bar">
            <span className="bar-name">{BAR_LABEL[key]}</span>
            <span className="bar-track" style={{ '--a': at(zone.from), '--b': zone.to === undefined ? '100%' : at(zone.to) } as CSSProperties}>
              <span className="bar-ahead" style={{ width: at(eaten + day.ahead[key]) }} />
              <span className="bar-eaten" style={{ width: at(eaten) }} />
            </span>
            {numbers ? (
              <span className="bar-now num">
                <b>{text(eaten)}</b>g
              </span>
            ) : null}
            <span className="sr-only">
              めやす{zone.from > 0 ? `${text(zone.from)}g` : ''}
              {zone.to === undefined ? '以上' : `${zone.from > 0 ? 'から' : ''}${text(zone.to)}gまで`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** ごはんのつまみの、1きざみ（g）。 */
const RICE_STEP = 10;

/** 今夜のごはんの量。つまみで自分の量に直せる（小さなしるしが、おすすめの量）。めんの日は、料理の量だけを出す。 */
function RiceCard({ day, body, catalog, onBody, onPlate }: { day: PersonDay; body: Body; catalog: Catalog; onBody: (next: Body) => void; onPlate: () => void }) {
  const plate = day.plate;
  const [draft, setDraft] = useState<number | null>(null);
  if (!plate) return null;
  const dinner = day.slots.find((s) => s.slot === 'dinner');
  const button = (
    <button type="button" className="to-plate" onClick={onPlate}>
      <Art name="dinner" size={40} />
      盛りつけ
    </button>
  );
  if (plate.rice === null || plate.riceBase === null) {
    return (
      <div className="rice-card">
        <ArtCluster names={dinner ? slotArt({ foods: ['plan'], dishes: dinner.dishes }, catalog) : []} size={56} />
        <p className="rice-g num">
          <b>{plate.portion.toFixed(1)}</b>人前
        </p>
        {button}
      </div>
    );
  }
  const base = plate.riceBase;
  const best = Math.round(base / RICE_STEP) * RICE_STEP;
  const g = draft ?? plate.rice;
  // ふつうの日の2倍まで。ただし、覚えておける倍率（3倍）を超えない。
  const max = Math.max(plate.rice, Math.min(Math.ceil((usualRice(body) * 2) / 50) * 50, Math.floor((base * 3) / RICE_STEP) * RICE_STEP));
  const commit = (value: number) => {
    setDraft(null);
    const { rice: _, ...rest } = body;
    onBody(value === best ? rest : { ...rest, rice: Math.min(3, Math.round((value / base) * 1000) / 1000) });
  };
  return (
    <div className="rice-card">
      <Art name="rice" size={56} />
      <div className="rice-pick">
        <p className="rice-g num">
          <b>{g}</b>g
        </p>
        <Slider label="今夜のごはん" text={`${g}g`} value={g} min={0} max={max} step={RICE_STEP} mark={best} onInput={setDraft} onCommit={commit} />
      </div>
      {button}
    </div>
  );
}
