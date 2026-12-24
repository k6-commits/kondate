// 書きかけの入力を、claude.ai で公開し直したあとの新しい版へ渡す。
//
// claude.ai のページ（Artifact）は、新しい版を公開すると、開いている人の画面もその場で読み直しになる。保存した記録
// （localStorage）は残るが、まだ送っていない文や、途中まで入れた初回設定は消えてしまう。claude.ai は、読み直す前に
// 「いまの書きかけ」を聞き（hot.snapshot）、見る人のブラウザの中だけにしまって、新しい版のはじめに渡す（hot.ready）。
// ここは、その受け渡しだけをする。ホーム画面に置く版と開発用の版には window.claude がないので、すぐに始めて、何も渡さない。
//
// 受け取るのは前の版が書いた値なので、使う側で形を確かめる（keptDraft の fits。違えば使わず、はじめの値で始める）。
import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

/** 値の形を確かめる関数。 */
export type Fits<T> = (v: unknown) => v is T;

interface Hot {
  data?: unknown;
  snapshot?: (current: () => unknown) => void;
  ready?: (start: (data: unknown) => void) => void;
}

/** 渡す形の番号。書きかけの意味を変えて、前の版の値をそのまま使えなくしたら上げる（前の版の書きかけは使わない）。 */
const SHAPE = 1;
/** 始める合図を待つ時間。合図が来なくても、画面を空のままにしない。 */
const READY_WAIT_MS = 3000;
/** これより長い文は渡さない（貼り付けた書き出しデータなど。しまえる大きさに限りがあり、ほかの書きかけまで渡せなくなる）。 */
const MAX_TEXT = 20_000;

/** いま画面に出ている書きかけ。 */
const live = new Map<string, unknown>();
/** 前の版から受け取った書きかけ。 */
let kept = new Map<string, unknown>();

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export const isText: Fits<string> = (v): v is string => typeof v === 'string';

function hotOf(): Hot | null {
  try {
    const hot = (window as { claude?: { hot?: Hot } }).claude?.hot;
    return typeof hot === 'object' && hot !== null ? hot : null;
  } catch {
    return null;
  }
}

/** 画面を始める。claude.ai の中では、前の版の書きかけを受け取ってから（1回だけ）。 */
export function startWithDrafts(start: () => void): void {
  const hot = hotOf();
  if (!hot) {
    start();
    return;
  }
  let started = false;
  const begin = (data: unknown) => {
    if (started) return;
    started = true;
    kept = new Map(isRecord(data) && data.v === SHAPE && isRecord(data.drafts) ? Object.entries(data.drafts) : []);
    start();
  };
  try {
    hot.snapshot?.(() => ({ v: SHAPE, drafts: Object.fromEntries(live) }));
    if (typeof hot.ready !== 'function') {
      begin(hot.data);
      return;
    }
    const timer = setTimeout(() => begin(undefined), READY_WAIT_MS);
    hot.ready((data) => {
      clearTimeout(timer);
      begin(data);
    });
  } catch {
    begin(undefined);
  }
}

/** 前の版から受け取った書きかけ（ないとき・形が違うときは undefined）。 */
export function keptDraft<T>(key: string, fits: Fits<T>): T | undefined {
  const v = kept.get(key);
  return fits(v) ? v : undefined;
}

/**
 * いまの書きかけを、次の版へ渡せるようにしておく（その部品が画面にあるあいだだけ。閉じたら、受け取った分も忘れる）。
 * undefined は、渡すものがないとき。
 */
export function useKeepDraft(key: string, value: unknown): void {
  useEffect(() => {
    if (value === undefined || (typeof value === 'string' && value.length > MAX_TEXT)) live.delete(key);
    else live.set(key, value);
  }, [key, value]);
  useEffect(
    () => () => {
      live.delete(key);
      kept.delete(key);
    },
    [key],
  );
}

/** 書きかけを渡せる文字の欄。使い方は useState と同じ。 */
export function useDraftText(key: string, initial = ''): [string, Dispatch<SetStateAction<string>>] {
  const [text, setText] = useState(() => keptDraft(key, isText) ?? initial);
  useKeepDraft(key, text);
  return [text, setText];
}
