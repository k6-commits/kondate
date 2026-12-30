// 体重を記録する。2回目からは、線で動きを見せる。ダイエットの人には、はじめのめやす（はじめたときの3%減）の線も引く。
import { useState } from 'react';
import type { Body, ISODate } from '../../engine';
import { bodyRangeOf, diffDays, recordWeight, slimWeight } from '../../engine';
import type { Member } from '../../engine';
import { kgText } from '../personal';
import { Panel } from './Panel';
import { PlusMinus, Slider } from './Slider';

const W = 320;
const H = 110;
const PAD = 10;

export function WeightPanel({ member, date, onSave, onClose }: { member: Member & { body: Body }; date: ISODate; onSave: (next: Body) => void; onClose: () => void }) {
  const { body } = member;
  const [kg, setKg] = useState(body.weightKg);
  const [min, max] = bodyRangeOf(member.ageBand)?.weight ?? [30, 200];
  // つまみは、いまの体重の近くだけを動かす（全体だと、0.1kg を選びにくい）。
  const near = 5;
  const from = Math.max(min, Math.floor(body.weightKg - near));
  const to = Math.min(max, Math.ceil(body.weightKg + near));
  const next = recordWeight(body, date, kg);
  return (
    <Panel
      title="体重"
      onClose={onClose}
      footer={
        <button type="button" className="btn btn--primary pick-go" onClick={() => onSave(next)}>
          記録
        </button>
      }
    >
      <PlusMinus label="体重" value={kg} min={min} max={max} step={0.1} onChange={setKg}>
        <b className="num">{kgText(kg)}</b>
        <small>kg</small>
      </PlusMinus>
      <Slider label="体重" text={`${kgText(kg)}kg`} value={kg} min={Math.min(from, kg)} max={Math.max(to, kg)} step={0.1} onInput={setKg} />
      {(next.weights?.length ?? 0) > 1 ? <WeightLine body={next} goal={body.goal === 'slim' ? slimWeight(body) : null} /> : null}
    </Panel>
  );
}

/** 体重の線（日付に合わせた横の位置で、点を結ぶ）。goal：めやすの線（ダイエットの人だけ）。 */
export function WeightLine({ body, goal }: { body: Body; goal: number | null }) {
  const records = body.weights ?? [];
  const first = records[0];
  const last = records[records.length - 1];
  const kgs = [...records.map((r) => r.kg), ...(goal === null ? [] : [goal])];
  // 小さな上下を大きく見せすぎないように、上下は 2kg より細かくしない。
  const mid = (Math.min(...kgs) + Math.max(...kgs)) / 2;
  const half = Math.max(1, (Math.max(...kgs) - Math.min(...kgs)) / 2);
  const days = Math.max(1, diffDays(last.date, first.date));
  const x = (date: ISODate) => PAD + (diffDays(date, first.date) / days) * (W - PAD * 2);
  const y = (kg: number) => PAD + ((mid + half - kg) / (half * 2)) * (H - PAD * 2);
  const points = records.map((r) => `${x(r.date).toFixed(1)} ${y(r.kg).toFixed(1)}`);
  return (
    <svg className="weight-line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`体重の記録${records.length}回、${kgText(first.kg)}kgから${kgText(last.kg)}kg${goal === null ? '' : `、めやす${kgText(goal)}kg`}`}>
      {goal === null ? null : (
        <>
          <path className="weight-goal" d={`M${PAD} ${y(goal).toFixed(1)}H${W - PAD}`} />
          <text className="weight-text" x={PAD} y={(y(goal) - 6).toFixed(1)}>
            めやす {kgText(goal)}
          </text>
        </>
      )}
      <path className="weight-path" d={`M${points.join('L')}`} />
      {/* 点は、はじめと、いまだけ（たくさん並ぶと、線が読みにくい）。 */}
      <circle className="weight-dot" cx={x(first.date)} cy={y(first.kg)} r="4" />
      <circle className="weight-dot" cx={x(last.date)} cy={y(last.kg)} r="5" />
    </svg>
  );
}
