// 動いているタイマーの札。料理モードでは、ほかの手順・ほかの料理のものを、ほかの画面では全部を出す。
// 押すとその手順を開き、×で止める。
import type { CookTimer } from '../cook';
import { clockLabel, clockText } from '../cook';
import { cls } from '../lib';
import { useNow } from '../useCook';
import { Art } from './Art';
import { Icon } from './Icon';

export function CookTimers({
  timers,
  onOpen,
  onStop,
  className,
}: {
  timers: readonly CookTimer[];
  onOpen: (timer: CookTimer) => void;
  onStop: (timer: CookTimer) => void;
  className?: string;
}) {
  const now = useNow(timers.length > 0);
  if (timers.length === 0) return null;
  const sorted = [...timers].sort((a, b) => a.endsAt - b.endsAt);
  return (
    <ul className={cls('timers', className)} aria-label="動いているタイマー">
      {sorted.map((t) => {
        const left = t.endsAt - now;
        const over = left <= 0;
        return (
          <li key={`${t.date}|${t.dishId}|${t.step}`} className={cls('timer-pill', over && 'is-over')}>
            <button type="button" className="timer-open" aria-label={`${t.name}のタイマー、${clockLabel(left)}`} onClick={() => onOpen(t)}>
              <Art name="timer" size={30} />
              <span className="timer-name">{t.name}</span>
              <span className="timer-left num">{over ? '時間です' : clockText(left)}</span>
            </button>
            <button type="button" className="timer-stop" aria-label={`${t.name}のタイマーを止める`} onClick={() => onStop(t)}>
              {over ? '止める' : <Icon name="close" size={16} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
