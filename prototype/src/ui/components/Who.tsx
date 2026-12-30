// 家族のしるし：名前の頭文字の丸。まわりの輪は、今日の目安のうち、食べた分（濃い色）と、このあとの分（うすい色）。
// 絵なので、読み上げはしない（押せる所に、名前を付ける）。
import type { CSSProperties } from 'react';
import { ringDash } from '../arc';
import type { Mark, Ring } from '../personal';
import { cls } from '../lib';
import { Icon } from './Icon';

const R = 17.6;
/** 線の太さ（personal.css の .who circle と同じ）。 */
const WIDTH = 3.6;
/** まだ体に合わせていない人の、点線の輪の刻みの数。 */
const DASHES = 12;
const STEP = (2 * Math.PI * R) / DASHES;

export function Who({
  mark,
  ring,
  dot = false,
  size = 40,
  className,
}: {
  mark: Mark;
  /** 輪（なければ、丸だけ）。empty＝まだ体に合わせていない人（点線の輪と、足すしるし）。 */
  ring?: Ring | 'empty';
  /** 確かめてほしいことがある人の、小さなしるし。 */
  dot?: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <span className={cls('who', !ring && 'is-plain', className)} style={{ '--c': mark.color, '--s': `${size}px` } as CSSProperties} aria-hidden="true">
      {ring ? (
        <svg viewBox="0 0 40 40" focusable="false">
          {ring === 'empty' ? (
            <circle className="who-rest is-empty" cx="20" cy="20" r={R} strokeDasharray={`${(STEP * 0.55).toFixed(2)} ${(STEP * 0.45).toFixed(2)}`} />
          ) : (
            <>
              <circle className="who-rest" cx="20" cy="20" r={R} />
              {ring.all > 0 ? <circle className="who-ahead" cx="20" cy="20" r={R} {...ringDash(ring.all, R, WIDTH)} /> : null}
              {ring.eaten > 0 ? <circle className="who-eaten" cx="20" cy="20" r={R} {...ringDash(ring.eaten, R, WIDTH)} /> : null}
            </>
          )}
        </svg>
      ) : null}
      <span className="who-face" data-long={mark.initial.length > 1 ? '' : undefined}>
        {mark.initial}
      </span>
      {ring === 'empty' ? (
        <span className="who-plus">
          <Icon name="plus" size={12} />
        </span>
      ) : dot ? (
        <span className="ask-dot" />
      ) : null}
    </span>
  );
}
