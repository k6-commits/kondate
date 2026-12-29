// きょうの輪：1日の目安のうち、食べた分（濃い色）と、このあとの分（うすい色）。まんなかに数字を置く。
// 食べる時間を決めている人には、外側に24時間の細い輪（緑＝食べる時間、丸＝いまの時刻。昼の12時が上）も出す。
import type { ReactNode } from 'react';
import type { EatWindow } from '../../engine';
import { arcPath, hourAngle, pointAt, ringDash } from '../arc';
import type { Ring } from '../personal';
import { cls } from '../lib';

const MID = 118;
const R = 88;
const WIDTH = 20;
const CLOCK_R = 110;

export function DayRing({ ring, window: eat, hour, children }: { ring: Ring; window?: EatWindow; /** いまの時刻（過ぎた日は null）。 */ hour: number | null; children: ReactNode }) {
  const from = eat ? hourAngle(eat.start) : 0;
  const now = eat && hour !== null ? pointAt(MID, MID, CLOCK_R, hourAngle(hour)) : null;
  return (
    <div className="day-ring">
      <svg viewBox="0 0 236 236" aria-hidden="true" focusable="false">
        <g transform={`rotate(-90 ${MID} ${MID})`}>
          <circle className="ring-rest" cx={MID} cy={MID} r={R} />
          {ring.all > 0 ? <circle className="ring-ahead" cx={MID} cy={MID} r={R} {...ringDash(ring.all, R, WIDTH)} /> : null}
          {ring.eaten > 0 ? <circle className="ring-eaten" cx={MID} cy={MID} r={R} {...ringDash(ring.eaten, R, WIDTH)} /> : null}
        </g>
        {eat ? (
          <>
            <circle className="ring-clock" cx={MID} cy={MID} r={CLOCK_R} />
            <path className="ring-window" d={arcPath(MID, MID, CLOCK_R, from, from + eat.hours * 15)} />
          </>
        ) : null}
        {now ? <circle className={cls('ring-now', isOpen(eat, hour) && 'is-open')} cx={now[0]} cy={now[1]} r="8" /> : null}
      </svg>
      <div className="day-mid">{children}</div>
    </div>
  );
}

/** いま、食べる時間の中か。 */
export const isOpen = (eat: EatWindow | undefined, hour: number | null): boolean =>
  !!eat && hour !== null && hour >= eat.start && hour < eat.start + eat.hours;
