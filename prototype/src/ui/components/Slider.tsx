// つまみ（左右に動かして量を選ぶ）と、数の左右の［−］［＋］。
import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { cls } from '../lib';
import { Icon } from './Icon';

const share = (v: number, min: number, max: number) => (max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0);

export function Slider({
  label,
  text,
  value,
  min,
  max,
  step = 1,
  zone,
  mark,
  onInput,
  onCommit,
}: {
  /** 読み上げの名前。 */
  label: string;
  /** 読み上げの値（'170g'）。 */
  text: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** ちょうどよい範囲（緑で示す）。 */
  zone?: readonly [number, number] | null;
  /** おすすめの位置（小さなしるし）。 */
  mark?: number;
  /** 動かしているあいだ、ずっと。 */
  onInput: (value: number) => void;
  /** 動かし終えたとき（指を離した・キーで動かした）。 */
  onCommit?: (value: number) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  // React の onChange は、動かしているあいだも呼ばれる。動かし終えたことは、ブラウザの change で受け取る。
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const done = () => commit.current?.(Number(el.value));
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, []);
  const style: Record<string, string> = { '--p': share(value, min, max).toFixed(4) };
  if (zone) {
    style['--a'] = share(zone[0], min, max).toFixed(4);
    style['--b'] = share(zone[1], min, max).toFixed(4);
  }
  if (mark !== undefined) style['--m'] = share(mark, min, max).toFixed(4);
  return (
    <span className={cls('slider', zone && 'has-zone')} style={style as CSSProperties}>
      {mark !== undefined ? <span className="slider-mark" aria-hidden="true" /> : null}
      <input
        ref={ref}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={text}
        onChange={(e) => onInput(Number(e.target.value))}
      />
    </span>
  );
}

/** 数の左右に［−］［＋］を置く。端の数では、押しても変わらない。 */
export function PlusMinus({
  label,
  value,
  min,
  max,
  step,
  onChange,
  children,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  children: ReactNode;
}) {
  // 0.1 を何度も足すと、ごく小さなずれが出るので、小数1けたにそろえる。
  const to = (v: number) => Math.min(max, Math.max(min, Math.round(v * 10) / 10));
  const atMin = value <= min;
  const atMax = value >= max;
  return (
    <div className="pm" role="group" aria-label={label}>
      <button type="button" className="pm-btn" aria-label="減らす" aria-disabled={atMin} onClick={() => !atMin && onChange(to(value - step))}>
        <Icon name="minus" size={22} />
      </button>
      <div className="pm-value">{children}</div>
      <button type="button" className="pm-btn" aria-label="増やす" aria-disabled={atMax} onClick={() => !atMax && onChange(to(value + step))}>
        <Icon name="plus" size={22} />
      </button>
    </div>
  );
}
