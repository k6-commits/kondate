// 「今週のおすすめ」を動かす React の道具：選んだ希望、作った3つの案、1日替える・書いて直す・元に戻す・決める。
// 画面を移っても続きが残るように、App がいつも持っている（画面を閉じても、作った案は消えない）。
//
// - 料理は、いつもまずアプリの計算で選ぶ。AI に頼めるときは、そのあとに1回だけ頼み、答えはエンジンに通してから見せる。
// - AI を待つあいだは［待たずに見る］で、いつでも計算の案に進める。もう見せたカードを、あとから勝手に入れ替えない。
// - 計算は、少し待ってから始める（「考えています」を先に描くため。古いスマホでは1秒近くかかることがある）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { AppState, Catalog, ISODate, OsusumeDecision, OsusumeMiss, OsusumePlan, OsusumeTheme, OsusumeWish } from '../engine';
import {
  OSUSUME_TEXT_MAX,
  askOsusume,
  askOsusumeWithAi,
  checkOsusumePlan,
  decideOsusume,
  osusumeAiPlans,
  osusumeAiRequest,
  osusumeAskRequest,
  osusumeKeptDates,
  osusumeMemory,
  osusumePlans,
  readOsusumeChanges,
  readOsusumePlans,
  swapOsusumeDay,
} from '../engine';
import { maskNames } from './ai';
import type { AiAnswer, AiMode, AiReader } from './ai';
import { keptDraft, useKeepDraft } from './drafts';
import {
  FAILED_TEXT,
  NOTHING_TO_UNDO_TEXT,
  UNDONE_TEXT,
  askMissText,
  changedDays,
  homeKey,
  isWishEdit,
  mainNameOf,
  mergeWish,
  sameWish,
  staleText,
  swapText,
  tidyWish,
} from './osusume';
import type { AiTurn, WishEdit } from './osusume';

/** 計算を始める前に、画面を描く時間（ミリ秒）。 */
const PAINT_MS = 30;

/**
 * 案を直したときの、さいごのやりとり。text は書いた希望（ボタンで替えたときは null）。
 * at：返事を出す所（替えた日の行か、書く欄の上か）。押した所のすぐ近くに出す。
 */
export interface OsusumeSaid {
  at: 'day' | 'ask';
  text: string | null;
  reply: string;
  changed: ISODate[];
  byAi: boolean;
}

/** 1つの案と、直す前の案。 */
export interface OsusumeDraft {
  plan: OsusumePlan;
  past: OsusumePlan[];
  said: OsusumeSaid | null;
}

/** 作った3つの案。 */
export interface OsusumeDesk {
  wish: OsusumeWish;
  /** 作ったときの記録と、家族と設定のしるし（homeKey）。 */
  made: AppState;
  home: string;
  /** ［ほかの3案を見る］を押した回数。 */
  turn: number;
  /** もう見せた料理（ほかの3案では、なるべく出さない）。 */
  shown: string[];
  drafts: OsusumeDraft[];
  misses: OsusumeMiss[];
  ai: AiTurn;
  picked: OsusumeTheme | null;
  /** ［ほかの3案を見る］を押す前の案。 */
  before: OsusumeDesk | null;
}

export type OsusumeBusy = { kind: 'plans'; ai: boolean } | { kind: 'ask'; ai: boolean; text: string };

export interface OsusumeTools {
  wish: OsusumeWish;
  edit: (change: WishEdit) => void;
  desk: OsusumeDesk | null;
  /** 選んでいる案。 */
  draft: OsusumeDraft | null;
  busy: OsusumeBusy | null;
  /** 希望の画面の上に出す知らせ（案を作り直してもらうわけ）。 */
  notice: string | null;
  /** 次に案を作るとき、AI に頼むか。 */
  byAi: boolean;
  /** 案を作る。希望が変わっていなければ、作った案のまま。change：希望の一部を変えてから作る。 */
  make: (change?: WishEdit) => void;
  another: () => void;
  /** ［ほかの3案を見る］の前の案に戻る。 */
  goBefore: () => void;
  /** AI を待つのをやめて、計算の答えで進む。 */
  skipAi: () => void;
  pick: (theme: OsusumeTheme) => void;
  swap: (date: ISODate, dishIds: string[]) => void;
  ask: (text: string) => void;
  /** 1つ前の案に戻す。at：［元に戻す］を押した所。 */
  undo: (at: OsusumeSaid['at']) => void;
  /** 選んでいる案に決める（保存するのは呼んだ側）。案がなければ null。 */
  decide: () => (OsusumeDecision & { wish: OsusumeWish; plan: OsusumePlan }) | null;
}

/** 作った案を、今の家族と献立では、もう出せないわけ。そのまま出せるなら null。 */
function staleWhy(state: AppState, catalog: Catalog, desk: OsusumeDesk): string | null {
  if (desk.home !== homeKey(state)) return '家族か設定が変わりました';
  // 1枚も組めなかったときは、献立や日付が少しでも変わったら、もう一度ためす。
  if (desk.drafts.length === 0) return desk.made === state ? null : '献立が変わりました';
  for (const d of desk.drafts) {
    const why = checkOsusumePlan(state, catalog, desk.wish, d.plan);
    if (why) return why;
  }
  return null;
}

interface Run {
  /** 作っている案の希望（書いた希望に答えているときは null）。 */
  wish: OsusumeWish | null;
  timer: number;
  ctl: AbortController | null;
  /** AI を待つのをやめる。 */
  skip: () => void;
}

interface Work {
  /** まだ、この仕事の答えを待っているか。 */
  live: () => boolean;
  /** AI に1回だけ頼む。 */
  asking: (call: (signal?: AbortSignal) => Promise<AiAnswer>) => Promise<AiAnswer>;
}

export function useOsusume({
  state,
  stateRef,
  epochRef,
  catalog,
  ai,
  aiMode,
  aiReady,
  watching,
}: {
  state: AppState;
  stateRef: RefObject<AppState>;
  /** 家族や記録を丸ごと入れ替えた回数。変わったら、作った案も選びかけも捨てる。 */
  epochRef: RefObject<number>;
  catalog: Catalog;
  ai: AiReader;
  aiMode: AiMode;
  /** AI に料理選びを頼める状態か（ai.canSuggest）。 */
  aiReady: boolean;
  /** カードか1週間の中身を見ているか（案が使えなくなったとき、わけを知らせるか）。 */
  watching: boolean;
}): OsusumeTools {
  const [edits, setEdits] = useState<WishEdit>(() => keptDraft('osusume', isWishEdit) ?? {});
  useKeepDraft('osusume', Object.keys(edits).length > 0 ? edits : undefined);
  const [desk, setDesk] = useState<OsusumeDesk | null>(null);
  const [busy, setBusy] = useState<OsusumeBusy | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = useRef<Run | null>(null);
  const seq = useRef(0);
  const epoch = useRef(epochRef.current);

  const wish = useMemo(() => mergeWish(state, edits), [state, edits]);
  const byAi = aiMode !== 'off' && aiReady;
  const byAiRef = useRef(byAi);
  byAiRef.current = byAi;

  const stop = useCallback(() => {
    const now = run.current;
    run.current = null;
    seq.current += 1;
    if (!now) return;
    window.clearTimeout(now.timer);
    now.ctl?.abort();
    setBusy(null);
  }, []);
  // 画面ごと消えるとき（家族のリセットなど）は、頼んだままにしない。
  useEffect(
    () => () => {
      const now = run.current;
      run.current = null;
      seq.current += 1;
      if (!now) return;
      window.clearTimeout(now.timer);
      now.ctl?.abort();
    },
    [],
  );

  /** 「考えています」を描いてから、仕事を始める。前の仕事は止める。 */
  const begin = (first: OsusumeBusy, making: OsusumeWish | null, work: (tools: Work) => Promise<void>) => {
    stop();
    const id = seq.current;
    const live = () => seq.current === id;
    const mine: Run = { wish: making, timer: 0, ctl: null, skip: () => undefined };
    run.current = mine;
    setNotice(null);
    setBusy(first);
    /** AI に1回だけ頼む。［待たずに見る］を押したら、返事を待たずに進む。 */
    const asking = (call: (signal?: AbortSignal) => Promise<AiAnswer>): Promise<AiAnswer> => {
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      mine.ctl = ctl;
      setBusy({ ...first, ai: true });
      return new Promise((resolve) => {
        mine.skip = () => {
          resolve({ miss: 'cancelled' });
          ctl?.abort();
        };
        call(ctl?.signal).then(resolve, () => resolve({ miss: 'none' }));
      });
    };
    mine.timer = window.setTimeout(() => {
      void work({ live, asking })
        .catch((e: unknown) => {
          console.error('きめとく：案を作れませんでした', e);
          if (live()) setNotice(FAILED_TEXT);
        })
        .finally(() => {
          if (!live()) return;
          run.current = null;
          setBusy(null);
        });
    }, PAINT_MS);
  };

  const clear = useCallback(() => {
    stop();
    setDesk(null);
    setEdits({});
    setNotice(null);
  }, [stop]);

  const start = (w: OsusumeWish, from: OsusumeDesk | null) => {
    if (!from) setDesk(null);
    const opts = { turn: from ? from.turn + 1 : 0, avoid: from?.shown ?? [] };
    begin({ kind: 'plans', ai: false }, w, async ({ live, asking }) => {
      let now = stateRef.current;
      const family = epochRef.current;
      let result = osusumePlans(now, catalog, w, opts);
      let turn: AiTurn = 'off';
      const req = byAiRef.current ? osusumeAiRequest(now, catalog, w, result, opts) : null;
      if (req) {
        const got = await asking((signal) => ai.suggest(req, catalog, signal));
        // 待つあいだに、やめた・家族ごと入れ替わった：この答えは使わない。
        if (!live() || epochRef.current !== family) return;
        if (stateRef.current !== now) {
          now = stateRef.current;
          result = osusumePlans(now, catalog, w, opts);
        }
        const read = 'answer' in got ? readOsusumePlans(got.answer, req, catalog) : null;
        if (read) result = osusumeAiPlans(now, catalog, w, result, read, opts);
        turn = read ? 'used' : 'miss' in got ? (got.miss === 'cancelled' ? 'skipped' : got.miss) : 'none';
      }
      const keep = new Set(w.keepMine ? osusumeKeptDates(now, catalog, w) : []);
      const seen = result.plans.flatMap((p) => p.meals.filter((m) => !keep.has(m.date)).flatMap((m) => m.dishIds.slice(0, 1)));
      const themes = result.plans.map((p) => p.theme);
      const liked = from?.picked ?? osusumeMemory(now)?.theme ?? null;
      setNotice(null);
      setDesk({
        wish: w,
        made: now,
        home: homeKey(now),
        turn: opts.turn,
        shown: [...new Set([...opts.avoid, ...seen])],
        drafts: result.plans.map((plan) => ({ plan, past: [], said: null })),
        misses: result.misses,
        ai: turn,
        picked: liked && themes.includes(liked) ? liked : (themes[0] ?? null),
        before: from && staleWhy(now, catalog, from) === null ? from : null,
      });
    });
  };

  const make = (change?: WishEdit) => {
    if (change) setEdits((cur) => ({ ...cur, ...change }));
    const w = tidyWish(state, catalog, change ? { ...wish, ...change } : wish);
    // 同じ希望で作っている途中なら、そのまま待つ。
    if (run.current?.wish && sameWish(run.current.wish, w)) return;
    // 同じ希望なら、作った案をそのまま見せる。AI に頼めなかった案は、頼めるようになっていれば作り直す（1日でも替えた案は残す）。
    const again = byAi && !!desk && desk.ai !== 'used' && desk.ai !== 'skipped' && desk.drafts.every((d) => d.past.length === 0);
    if (desk && !again && sameWish(desk.wish, w) && staleWhy(state, catalog, desk) === null) {
      setNotice(null);
      return;
    }
    start(w, null);
  };

  const draft = desk?.drafts.find((d) => d.plan.theme === desk.picked) ?? null;

  /** 選んでいる案を直す（直す前の案は、［元に戻す］のために残す）。 */
  const revise = (from: OsusumeDraft, plan: OsusumePlan | null, said: OsusumeSaid) => {
    setDesk((cur) => {
      if (!cur) return cur;
      // 待つあいだに、その案が替わっていたら使わない。
      return {
        ...cur,
        drafts: cur.drafts.map((d) => (d.plan === from.plan ? { plan: plan ?? d.plan, past: plan ? [...d.past, d.plan] : d.past, said } : d)),
      };
    });
  };

  const undoFrom = (from: OsusumeDraft, at: OsusumeSaid['at'], text: string | null) => {
    const last = from.past[from.past.length - 1];
    if (!last) {
      revise(from, null, { at, text, reply: NOTHING_TO_UNDO_TEXT, changed: [], byAi: false });
      return;
    }
    const said: OsusumeSaid = { at, text, reply: UNDONE_TEXT, changed: changedDays(from.plan, last), byAi: false };
    setDesk((cur) => cur && { ...cur, drafts: cur.drafts.map((d) => (d.plan === from.plan ? { plan: last, past: d.past.slice(0, -1), said } : d)) });
  };

  const swap = (date: ISODate, dishIds: string[]) => {
    if (!desk || !draft || busy) return;
    const plan = swapOsusumeDay(stateRef.current, catalog, desk.wish, draft.plan, date, dishIds);
    revise(draft, plan, { at: 'day', text: null, reply: swapText(date, mainNameOf(stateRef.current, catalog, { dishIds })), changed: [date], byAi: false });
  };

  const ask = (value: string) => {
    const text = value.trim().slice(0, OSUSUME_TEXT_MAX);
    if (!desk || !draft || busy || text === '') return;
    const from = draft;
    const w = desk.wish;
    begin({ kind: 'ask', ai: false, text }, null, async ({ live, asking }) => {
      const now = stateRef.current;
      const family = epochRef.current;
      const rules = askOsusume(now, catalog, w, from.plan, text);
      if (rules.undo) {
        undoFrom(from, 'ask', text);
        return;
      }
      let answer = rules;
      let turn: AiTurn = 'off';
      // ルールで読めないとき（「いつも AI」なら、いつも）だけ、AI に頼む。名前は番号に置き換えて送る。
      const wanted = byAiRef.current && (rules.unread || aiMode === 'always');
      const req = wanted ? osusumeAskRequest(now, catalog, w, from.plan, text, (t) => maskNames(t, now.household.members)) : null;
      if (req) {
        const got = await asking((signal) => ai.suggest(req, catalog, signal));
        if (!live() || epochRef.current !== family) return;
        const read = 'answer' in got ? readOsusumeChanges(got.answer, req, catalog) : null;
        if (read) answer = askOsusumeWithAi(stateRef.current, catalog, w, from.plan, text, read);
        turn = read ? 'used' : 'miss' in got ? (got.miss === 'cancelled' ? 'skipped' : got.miss) : 'none';
      }
      const more = turn === 'used' || !rules.unread ? '' : askMissText(turn);
      revise(from, answer.plan, { at: 'ask', text, reply: `${answer.reply}${more}`, changed: answer.changed, byAi: turn === 'used' && answer.plan !== null });
    });
  };

  const decide: OsusumeTools['decide'] = () => {
    if (!desk || !draft || busy) return null;
    const now = stateRef.current;
    const r = decideOsusume(now, catalog, desk.wish, draft.plan);
    if (r.ok) {
      clear();
    } else {
      // 決めるまでに、家族や献立が変わっていた。選んだ希望は残して、案だけ作り直してもらう。
      setDesk(null);
      setNotice(staleText(checkOsusumePlan(now, catalog, desk.wish, draft.plan)));
    }
    return { ...r, wish: desk.wish, plan: draft.plan };
  };

  // 家族ごと入れ替わったら、作った案も選びかけも捨てる。家族・設定・献立・日付が変わって、案が合わなくなったら、作り直してもらう。
  useEffect(() => {
    if (epoch.current !== epochRef.current) {
      epoch.current = epochRef.current;
      clear();
      return;
    }
    if (!desk) return;
    const why = staleWhy(state, catalog, desk);
    if (why === null) {
      if (desk.before && staleWhy(state, catalog, desk.before) !== null) setDesk({ ...desk, before: null });
      return;
    }
    setDesk(null);
    // ほかの3案を作っているところなら、そのまま待つ（新しい案は、今の献立で作る）。
    if (busy?.kind === 'plans') return;
    stop();
    if (watching) setNotice(staleText(why));
  }, [state]);

  return {
    wish,
    edit: (change) => {
      setNotice(null);
      setEdits((cur) => ({ ...cur, ...change }));
    },
    desk,
    draft,
    busy,
    notice,
    byAi,
    make,
    another: () => {
      if (desk && busy?.kind !== 'plans') start(desk.wish, desk);
    },
    goBefore: () => {
      stop();
      setDesk((cur) => cur?.before ?? cur);
    },
    skipAi: () => run.current?.skip(),
    pick: (theme) => {
      if (theme === desk?.picked) return;
      // ほかの案に移ったら、前の案に書いた希望の答えは待たない。
      stop();
      setDesk((cur) => cur && { ...cur, picked: theme });
    },
    swap,
    ask,
    undo: (at) => {
      if (draft && !busy) undoFrom(draft, at, null);
    },
    decide,
  };
}
