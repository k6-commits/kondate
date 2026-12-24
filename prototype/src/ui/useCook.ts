// 料理モードのための React の道具：今の時刻・タイマーの音・画面を消さない。
import { useEffect, useState } from 'react';
import { quiet, ring } from './alarm';
import { ringState } from './cook';
import type { CookTimer } from './cook';

/** 今の時刻（ミリ秒）。running のあいだだけ、短い間隔で描き直す。 */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [running]);
  return now;
}

/** タイマーの時間が来たら、音と振動で知らせる（どの画面を開いていても）。止めるか、しばらくたったら鳴りやむ。 */
export function useAlarm(timers: readonly CookTimer[]): void {
  useEffect(() => {
    let t: number | undefined;
    const check = () => {
      window.clearTimeout(t);
      const { ringing, next } = ringState(timers, Date.now());
      if (ringing) ring();
      else quiet();
      // 端末が眠っていたあとは、画面に戻ったときに確かめ直す（下の visibilitychange）。
      if (next !== null) t = window.setTimeout(check, Math.min(next + 5, 60_000));
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, [timers]);
  useEffect(() => quiet, []);
}

/** 料理モードのあいだ、画面が自動で消えないようにする（使えないブラウザでは何もしない）。消えないようにできているかを返す。 */
export function useWakeLock(active: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!active) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const request = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const got = (await navigator.wakeLock?.request('screen')) ?? null;
        if (over) {
          void got?.release().catch(() => undefined);
          return;
        }
        lock = got;
        setHeld(got !== null);
      } catch {
        setHeld(false);
      }
    };
    // ほかのアプリに移ると、ブラウザが外す。戻ったときに、もう一度頼む。
    const again = () => void request();
    void request();
    document.addEventListener('visibilitychange', again);
    return () => {
      over = true;
      setHeld(false);
      document.removeEventListener('visibilitychange', again);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
  return held;
}
