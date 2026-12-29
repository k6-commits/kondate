// 端末の通知（端末に入れるアプリだけ）を、端末に頼む：受け取ってよいかを聞く・予約する・取り消す・押されたら開く。
// いつ・どんな文で出すかは notices.ts。ブラウザで動く版では、何もしない（available が false）。
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppState, Catalog } from '../engine';
import type { DeviceNotice, NoticePermission, NoticeTarget } from '../device';
import { device } from '../device';
import type { CookTimer } from './cook';
import type { NoticePrefs } from './notices';
import { NOTICE_DEFAULTS, TIMER_LEAD_MS, noticesByDay, timerNotices } from './notices';

/** 献立や設定が変わってから、予約し直すまで待つ長さ（続けて変えたときに、まとめて1回にする）。 */
export const NOTICE_WAIT_MS = 1500;

/** 通知を断ってあるとき（押しても出せない）の知らせ。 */
export const NOTICE_DENIED_TOAST = '通知が許可されていないので、知らせられません。スマホの設定で変えられます。';

/** 動いているタイマーの知らせ方。app：アプリを開いているあいだだけ／on：閉じていても、通知で知らせる。 */
export type TimerNotice = 'app' | 'on';

export interface NoticeTools {
  /** 通知を使える版か（スマホアプリだけ）。 */
  available: boolean;
  /** 今の設定（まだ決めていなければ undefined）。 */
  prefs: NoticePrefs | undefined;
  /** スマホが許可しているか（確かめている途中は null）。 */
  permission: NoticePermission | null;
  /** 時刻どおりに知らせる許しが、スマホの設定にあるか（Android だけの決まり。料理のタイマーは、なくても遅れないようにしてある）。 */
  exact: boolean;
  timer: TimerNotice;
  /** 通知を出してよいかを、端末が聞いている途中か。 */
  asking: boolean;
  /** はじめの1回：受け取る（スマホの確認の画面を出す）。受け取れるようになったら true。答える前に［いらない］を押したら null。 */
  accept: () => Promise<boolean | null>;
  /** はじめの1回：今日の夕食と買い物の日の通知は、いらない。 */
  decline: () => void;
  /** 設定を変える。入れるときに、まだ許可がなければ、スマホの確認の画面を出す。入れられなければ false（変えない）。 */
  change: (patch: Partial<NoticePrefs>) => Promise<boolean>;
  /** 料理のタイマーを動かしたとき：まだ聞いていなければ、通知を出してよいかを聞く。 */
  timerStarted: () => void;
  openSettings: () => void;
  /** スマホの設定の、時刻どおりに知らせる許しの画面（アラームとリマインダー）を開く。 */
  openExact: () => void;
}

const OFF: NoticePrefs = { ...NOTICE_DEFAULTS, dinner: false, shopping: false, timer: false };

const hidden = () => document.visibilityState === 'hidden';

export function useNotices({
  state,
  catalog,
  prefs,
  onPrefs,
  timers,
  active,
  onOpen,
}: {
  state: AppState;
  catalog: Catalog;
  prefs: NoticePrefs | undefined;
  onPrefs: (next: NoticePrefs) => void;
  timers: readonly CookTimer[];
  /** 家族を設定してあるか（はじめの画面のあいだは、通知を出さない）。 */
  active: boolean;
  /** 通知を押したとき。 */
  onOpen: (target: NoticeTarget) => void;
}): NoticeTools {
  const [api] = useState(() => device()?.notices ?? null);
  const [permission, setPermission] = useState<NoticePermission | null>(null);
  const [exact, setExact] = useState(true);
  const [asking, setAsking] = useState(false);

  // 許可は、スマホの設定でいつでも変えられる。開いたときと、アプリに戻ったときに、確かめ直す（Mac は、設定を開いても
  // アプリの窓が見えたままなので、窓に戻ったこと（focus）でも）。
  useEffect(() => {
    if (!api) return;
    let over = false;
    const check = () => {
      if (hidden()) return;
      api.permission().then(
        (p) => {
          if (!over) setPermission(p);
        },
        () => undefined,
      );
      api.exact().then(
        (ok) => {
          if (!over) setExact(ok);
        },
        () => undefined,
      );
    };
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [api]);

  // 今日の夕食・買い物の日：献立・買い物・設定（時刻どおりに知らせる許しも）が変わったら、少し待ってから、2週間先までを予約し直す。計算は1日分ずつ、画面の
  // 合間に進める（押したボタンの反応を遅らせないように）。アプリを閉じるときは、残りを一度に済ませる。
  const sentDaily = useRef<string | null>(null);
  const dailyOn = active && permission === 'granted' && !!prefs && (prefs.dinner || prefs.shopping);
  useEffect(() => {
    if (!api || permission === null) return;
    const days = dailyOn && prefs ? noticesByDay(state, catalog, prefs, Date.now()) : null;
    const list: DeviceNotice[] = [];
    let t: number | undefined;
    let done = false;
    const send = () => {
      done = true;
      const key = JSON.stringify([exact, list]);
      if (key === sentDaily.current) return;
      sentDaily.current = key;
      api.replace('daily', list).catch(() => {
        sentDaily.current = null;
      });
    };
    /** 1日分を足す。残りがなければ true。 */
    const oneDay = (): boolean => {
      const day = days?.next();
      if (!day || day.done) return true;
      list.push(...day.value);
      return false;
    };
    const step = () => {
      if (oneDay()) send();
      else t = window.setTimeout(step, 0);
    };
    const onHide = () => {
      if (done || !hidden()) return;
      window.clearTimeout(t);
      while (!oneDay());
      send();
    };
    t = window.setTimeout(step, NOTICE_WAIT_MS);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [api, permission, exact, dailyOn, prefs, state, catalog]);

  // 料理のタイマー：動かしたときに予約しておく（アプリが急に終わっても、知らせられるように）。アプリを開いているあいだは、時間に
  // なる少し前に取り消す（アプリの音で知らせる）。閉じているあいだは、触らない（遅れて出る通知を、取り消してしまわないように）。
  const timerOn = active && permission === 'granted' && (prefs?.timer ?? true);
  const sentTimer = useRef<string | null>(null);
  useEffect(() => {
    if (!api || permission === null) return;
    let t: number | undefined;
    const sync = () => {
      window.clearTimeout(t);
      const lead = hidden() ? 0 : TIMER_LEAD_MS;
      const now = Date.now();
      const list = timerOn ? timerNotices(timers, now + lead) : [];
      // 時刻どおりに知らせる許しが変わったら（スマホの設定を変えて戻ったとき）、動いているタイマーも頼み直す。
      const key = list.length > 0 ? JSON.stringify([exact, list]) : '[]';
      if (key !== sentTimer.current) {
        sentTimer.current = key;
        api.replace('timer', list).catch(() => {
          sentTimer.current = null;
        });
      }
      if (list.length > 0) {
        t = window.setTimeout(() => {
          if (!hidden()) sync();
        }, list[0].at - lead - now + 20);
      }
    };
    const onVisibility = () => {
      // 戻ってきたら、もう出ている「時間です」を片づける（画面に出ているので）。
      if (!hidden()) void api.clear('timer').catch(() => undefined);
      sync();
    };
    sync();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [api, permission, timerOn, timers, exact]);

  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => api?.onTap((target) => open.current(target)), [api]);

  const ask = useCallback(async (): Promise<boolean> => {
    if (!api) return false;
    setAsking(true);
    try {
      const p = await api.ask();
      setPermission(p);
      return p === 'granted';
    } catch {
      return false;
    } finally {
      setAsking(false);
    }
  }, [api]);

  /** はじめの1回の答えを待っているか（待っているあいだに［いらない］を押したら、あとから来た答えでは変えない）。 */
  const waiting = useRef(false);
  const accept = async (): Promise<boolean | null> => {
    waiting.current = true;
    const ok = await ask();
    if (!waiting.current) return null;
    waiting.current = false;
    onPrefs(ok ? NOTICE_DEFAULTS : OFF);
    return ok;
  };
  const decline = () => {
    waiting.current = false;
    onPrefs({ ...OFF, timer: true });
  };
  const change = async (patch: Partial<NoticePrefs>): Promise<boolean> => {
    const turnsOn = patch.dinner === true || patch.shopping === true || patch.timer === true;
    if (turnsOn && permission !== 'granted' && !(await ask())) return false;
    onPrefs({ ...(prefs ?? { ...OFF, timer: true }), ...patch });
    return true;
  };
  /** この起動のあいだに、タイマーのことで聞いたか（断られたあとで、また聞かない）。 */
  const askedForTimer = useRef(false);
  const timerStarted = () => {
    if (!api || askedForTimer.current || permission !== 'prompt' || prefs?.timer === false) return;
    askedForTimer.current = true;
    void ask().then((ok) => {
      if (!ok) onPrefs({ ...(prefs ?? OFF), timer: false });
    });
  };

  return {
    available: api !== null,
    prefs,
    permission,
    exact,
    timer: timerOn ? 'on' : 'app',
    asking,
    accept,
    decline,
    change,
    timerStarted,
    openSettings: () => void api?.openSettings().catch(() => undefined),
    openExact: () => void api?.askExact().catch(() => undefined),
  };
}
