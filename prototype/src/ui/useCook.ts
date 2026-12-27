// 料理モードのための React の道具：今の時刻・タイマーの音・画面を消さない。
import { useEffect, useRef, useState } from 'react';
import { device } from '../device';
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

/**
 * タイマーの時間が来たら、音と振動で知らせる（どの画面を開いていても）。止めるか、しばらくたったら鳴りやむ。
 * noticed：アプリを閉じているあいだは、スマホの通知が知らせる（スマホアプリ）。そのあいだは鳴らさず、戻ってきても、そのあいだに
 * 終わった分は鳴らさない（二重に鳴らさない）。
 */
export function useAlarm(timers: readonly CookTimer[], noticed = false): void {
  /** アプリを閉じていた（通知に任せていた）か。 */
  const away = useRef(false);
  /** これより前に終わったタイマーは、鳴らさない。 */
  const toldUntil = useRef(0);
  useEffect(() => {
    let t: number | undefined;
    const check = () => {
      window.clearTimeout(t);
      const now = Date.now();
      if (noticed && document.visibilityState === 'hidden') {
        away.current = true;
        quiet();
        return;
      }
      if (away.current) {
        away.current = false;
        toldUntil.current = now;
      }
      const { ringing, next } = ringState(timers.filter((x) => x.endsAt > toldUntil.current), now);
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
  }, [timers, noticed]);
  useEffect(() => quiet, []);
}

/** 料理モードのあいだ、画面が自動で消えないようにする（使えないブラウザでは何もしない）。消えないようにできているかを返す。 */
export function useWakeLock(active: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!active) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    // スマホアプリ：端末の機能で頼む（iPhone のアプリの中では、ブラウザの wakeLock を使えないことがある）。
    const d = device();
    if (d) {
      d.keepAwake(true).then(
        (ok) => {
          if (!over) setHeld(ok);
        },
        () => undefined,
      );
      return () => {
        over = true;
        setHeld(false);
        void d.keepAwake(false).catch(() => undefined);
      };
    }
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
