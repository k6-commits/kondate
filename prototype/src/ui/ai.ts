// AI での読み取りと、「今週のおすすめ」の料理選び。ふだんはエンジンのルールベース（parseMessage）と計算（osusumePlans）で足り、
// 必要なときだけ AI に頼む。
//   1. claude.ai の Artifact の中：window.claude.use('sample') の sample.json（利用者の Claude の利用枠を使う）
//   2. ホーム画面に置く版：Netlify の関数（/api/parse と /api/osusume）。開発時：VITE_PARSE_API のサーバー（読み取りだけ）
//   3. どちらもなければルールと計算だけ
// AI には家族のニックネームを送らない（member の id に置き換える）。日付はモデルに計算させず、表から選ばせる。
// 結果は必ずエンジンの validateCommands で検証し、1件も残らなければルールに戻る。
import type { AppState, Catalog, Genre, ISODate, Member, OsusumeAiRequest, ParsedCommand, Protein } from '../engine';
import {
  GENRE_LABEL,
  PROTEIN_LABEL,
  UNREADABLE_REPLY,
  WEEKDAY_JA,
  addDays,
  handleUserText,
  osusumeAiPrompt,
  parseMessage,
  validateCommands,
  weekStartOf,
  weekdayOf,
} from '../engine';
import { device } from '../device';
import type { DeviceReply } from '../device';

export type AiMode = 'auto' | 'always' | 'off';

/** checking：確かめている／claude：Claude が使える／server：サーバー（Netlify の関数・開発用）が使える／none：AI なし／blocked：この表示中は使えない。 */
export type AiStatus = 'checking' | 'claude' | 'server' | 'none' | 'blocked';

export const AI_MODES: { id: AiMode; label: string; note: string }[] = [
  {
    id: 'auto',
    label: 'おまかせ（ルールで読めないときだけ AI）',
    note: 'ルールで読めた書き込みは AI に送りません。Claude の利用枠を使う回数を抑えます。',
  },
  { id: 'always', label: 'いつも AI', note: '書き込みのたびに AI に頼みます。' },
  { id: 'off', label: '使わない', note: '書き込みはルールだけで読み取り、「今週のおすすめ」はアプリの計算で選びます。' },
];

export interface AiReading {
  /** 検証ずみで、1件以上あるときだけ入る。null ならルールで処理する。 */
  commands: ParsedCommand[] | null;
  source: 'ai' | 'rules';
  /** 画面に小さく出す知らせ（混み合っている、など）。 */
  notice?: string;
}

/**
 * AI から答えがなかったわけ。expired：見ている人の Claude のログインが切れた／blocked：この画面では使えない／
 * limited：混み合っている（短いあいだに頼みすぎた）／cancelled：待つのをやめた／none：そのほか（届かない・断られた・形が違う）。
 */
export type AiMiss = 'expired' | 'blocked' | 'limited' | 'cancelled' | 'none';
/** AI に1回頼んだ結果。answer は、まだ確かめていない値（使う側で、形と中身を確かめる）。 */
export type AiAnswer = { answer: unknown } | { miss: AiMiss };

/** この表示中は AI を止めるエラー。 */
const BLOCKING_CODES = new Set(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed']);

/** session_expired（見ている人の Claude のログインが切れた）の知らせ。AI は止めず、次の書き込みでまた頼む。 */
export const SESSION_EXPIRED_NOTICE = 'Claude のログインが切れているため、ルールで読み取りました。ログインし直すと、また AI で読み取れます。';

interface SampleOptions {
  modelTier?: 'quick' | 'default' | 'complex';
  signal?: AbortSignal;
}

interface SampleLike {
  json: (input: string, options?: SampleOptions) => Promise<unknown>;
}

interface ClaudeHost {
  use?: (name: string) => unknown;
}

export interface AiReaderOptions {
  /** 書き込みを読むサーバーの URL。省略すると、開発用の VITE_PARSE_API を使う。 */
  parseApi?: string;
  /** 「今週のおすすめ」の料理を選ぶサーバーの URL（ホーム画面に置く版。開発用のサーバーには、この口がない）。 */
  osusumeApi?: string;
  /** window.claude を返す（テスト用に差し替えられる）。 */
  host?: () => ClaudeHost | undefined;
  /**
   * AI を使わない（ホーム画面に置く版。claude.ai の外なので Claude がなく、サーバーも使わない）。
   * はじめから 'none' にして、確かめもしない（「確かめています」を一度も出さない）。
   */
  rulesOnly?: boolean;
  /**
   * サーバー（parseApi）に、AI で読めるか（鍵があるか）を起動時に1回聞く（ホーム画面に置く版。GET で llm: true なら
   * 'server'、それ以外・届かないときは 'none'）。聞かないときは、サーバーがあれば使えるものとして扱う（開発用）。
   */
  probe?: boolean;
}

/** ホーム画面に置く版の、書き込みの読み取りの口（Netlify の関数。netlify/functions/parse.ts）。ページと同じオリジン。 */
export const PWA_PARSE_API = './api/parse';

/** ホーム画面に置く版の、「今週のおすすめ」を AI に選んでもらう口（netlify/functions/osusume.ts）。使えるかは、上の口に聞く（鍵が同じ）。 */
export const PWA_OSUSUME_API = './api/osusume';

/** 起動時にサーバーへ聞くときの上限（届かなければ、ルールだけで読む）。 */
export const PROBE_TIMEOUT_MS = 5_000;
/** 書き込みの読み取りを、サーバーに頼むときの上限。 */
const READ_TIMEOUT_MS = 15_000;
/** 「今週のおすすめ」を、サーバーに頼むときの上限（サーバーは25秒で切り上げて、答えがなかったと返す）。 */
export const SUGGEST_TIMEOUT_MS = 30_000;

/**
 * ホーム画面に置く版で、AI を使えないとき（主催者が鍵を入れていない・電波がない・確かめている途中）の、AI の説明に出す文。
 * 家族と設定と案内で同じ文にする。
 */
export const RULES_ONLY_TEXT = 'いまは AI を使わず、書き込みはルールだけで読み取り、「今週のおすすめ」はアプリの計算で選びます。';

/** ホーム画面に置く版で、AI（Netlify の関数）が使えるときの様子の文。 */
export const PWA_AI_SERVER_TEXT =
  'AI（Claude）に、書き込みの読み取りと「今週のおすすめ」の料理選びを頼めます。電波がないときや、AI が使えないときは、ルールとアプリの計算で進めます。';

/** 書き込みを読むときに、名前をどう扱うか（どちらの版でも同じ）。 */
export const READ_AI_PRIVACY_TEXT = '書き込みを読むときは、家族の名前を「member_1」のような番号に置き換えて送ります。';

/** ホーム画面に置く版で、書き込みを読むときに AI に送るものの説明（serverParseBody と同じ決まり）。 */
export const PWA_AI_PRIVACY_TEXT = `${READ_AI_PRIVACY_TEXT}アレルギーなどの除外・献立・在庫は送りません。`;

/** 「今週のおすすめ」で AI に送るものの説明（エンジンの OsusumeAiRequest と同じ決まり。どちらの版でも同じ）。 */
export const OSUSUME_AI_PRIVACY_TEXT =
  '「今週のおすすめ」では、［3つの案を見る］などのボタンを押したときに、家族の人数と年齢の区分・作る曜日と時間・予算・国・使い切りたい物・定番の料理・決まっている日の料理・選べる料理の一覧・いまの案・書いた希望を送ります。名前とアレルギーの内容は送りません（食べられない料理は、はじめから一覧に入れません）。';

/** 読み取りの設定の選び方。本番の版（ホーム画面に置く版と、スマホアプリ）では、利用枠（claude.ai の Claude）の話をしない。 */
export function aiModesFor(live: boolean): { id: AiMode; label: string; note: string }[] {
  if (!live) return AI_MODES;
  return AI_MODES.map((m) => (m.id === 'auto' ? { ...m, note: 'ルールで読めた書き込みは AI に送りません（AI に頼む回数を抑えます）。' } : m));
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isSample(v: unknown): v is SampleLike {
  return (typeof v === 'function' || isRecord(v)) && typeof (v as { json?: unknown }).json === 'function';
}

function defaultHost(): ClaudeHost | undefined {
  if (typeof window === 'undefined') return undefined;
  const claude = (window as unknown as { claude?: unknown }).claude;
  return isRecord(claude) || typeof claude === 'function' ? (claude as ClaudeHost) : undefined;
}

/** サーバーの答え（スマホアプリの端末の機能で受け取ったもの）を、AiAnswer にする。 */
function answerOf({ status, data }: DeviceReply): AiAnswer {
  // JSON でない答え（文字のまま）は使わない。
  if (status >= 200 && status < 300 && data !== null && typeof data === 'object') return { answer: data };
  return { miss: status === 429 ? 'limited' : 'none' };
}

/**
 * スマホアプリから、サーバーに1回だけ送る（端末の機能で送る。画面はサーバーとは別の場所で開いているので、fetch では断られる）。
 * 送ったあとで取り消すことはできないので、待つのだけをやめる（あとから届いた答えは捨てる）。
 */
function postFromDevice(send: () => Promise<DeviceReply>, timeoutMs: number, signal?: AbortSignal): Promise<AiAnswer> {
  return new Promise((resolve) => {
    const done = (a: AiAnswer) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      resolve(a);
    };
    const cancel = () => done({ miss: 'cancelled' });
    const timer = setTimeout(() => done({ miss: 'none' }), timeoutMs);
    signal?.addEventListener('abort', cancel);
    send().then(
      (r) => done(answerOf(r)),
      () => done({ miss: 'none' }),
    );
  });
}

/** サーバーに1回だけ送り、JSON の答えを受け取る。時間切れ・届かない・断られた・JSON でないときは miss。例外は投げない。 */
async function postJson(url: string, body: unknown, timeoutMs: number, signal?: AbortSignal): Promise<AiAnswer> {
  const d = device();
  if (d) return postFromDevice(() => d.request(url, { method: 'POST', body, timeoutMs }), timeoutMs, signal);
  if (typeof fetch !== 'function') return { miss: 'none' };
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal?.addEventListener('abort', stop);
  const timer = setTimeout(stop, timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (!res.ok) return { miss: res.status === 429 ? 'limited' : 'none' };
    return { answer: await res.json() };
  } catch {
    return { miss: signal?.aborted ? 'cancelled' : 'none' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/**
 * 開発用のサーバー。Artifact 用の1枚の HTML（--mode single）と、ホーム画面に置く版（--mode pwa）と、スマホアプリ（--mode native）
 * では使わない（外部へ通信しない。サーバーの URL もビルドに入れない）。
 */
export function devParseApi(): string | undefined {
  if (import.meta.env.MODE === 'single' || import.meta.env.MODE === 'pwa' || import.meta.env.MODE === 'native') return undefined;
  const url = import.meta.env.VITE_PARSE_API;
  return typeof url === 'string' && url.trim() ? url.trim() : undefined;
}

export class AiReader {
  private statusValue: AiStatus;
  private sample: SampleLike | null = null;
  private started = false;
  /** ログインが切れたと知らせたか（続けて切れているあいだは、もう知らせない。ほかの結果が来たら戻す）。 */
  private expiredTold = false;
  private readonly listeners = new Set<() => void>();
  private readonly parseApi: string | undefined;
  private readonly osusumeApi: string | undefined;
  private readonly host: () => ClaudeHost | undefined;
  private readonly rulesOnly: boolean;
  private readonly probe: boolean;

  constructor(options: AiReaderOptions = {}) {
    this.rulesOnly = options.rulesOnly === true;
    this.probe = options.probe === true;
    this.parseApi = this.rulesOnly ? undefined : (options.parseApi ?? devParseApi());
    this.osusumeApi = this.rulesOnly ? undefined : options.osusumeApi;
    this.host = options.host ?? defaultHost;
    this.statusValue = this.rulesOnly ? 'none' : 'checking';
  }

  get status(): AiStatus {
    return this.statusValue;
  }

  /** AI に頼める状態か。 */
  get available(): boolean {
    return this.statusValue === 'claude' || this.statusValue === 'server';
  }

  /** 「今週のおすすめ」の料理選びを、AI に頼める状態か。 */
  get canSuggest(): boolean {
    return this.statusValue === 'claude' || (this.statusValue === 'server' && !!this.osusumeApi);
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = (): AiStatus => this.statusValue;

  private setStatus(status: AiStatus): void {
    if (this.statusValue === status) return;
    this.statusValue = status;
    for (const fn of [...this.listeners]) fn();
  }

  private fallbackStatus(): AiStatus {
    return this.parseApi ? 'server' : 'none';
  }

  /** 起動時に一度だけ呼ぶ。Artifact の中なら sample を裏で待つ（最大10秒ほど。画面は止めない）。 */
  start(): void {
    if (this.started) return;
    this.started = true;
    if (this.rulesOnly) return;
    const host = this.host();
    if (!host || typeof host.use !== 'function') {
      if (this.probe && this.parseApi) {
        void this.probeServer(this.parseApi);
        return;
      }
      this.setStatus(this.fallbackStatus());
      return;
    }
    let pending: Promise<unknown>;
    try {
      pending = Promise.resolve(host.use('sample'));
    } catch {
      this.setStatus(this.fallbackStatus());
      return;
    }
    pending.then(
      (s) => {
        if (this.statusValue === 'blocked') return;
        if (isSample(s)) {
          this.sample = s;
          this.setStatus('claude');
        } else {
          this.setStatus(this.fallbackStatus());
        }
      },
      () => {
        if (this.statusValue !== 'blocked') this.setStatus(this.fallbackStatus());
      },
    );
  }

  /**
   * 使えないと答えたサーバーに、もう一度聞く（「今週のおすすめ」を開いたとき）。電波のない所で開いたあと・主催者が鍵を入れた
   * あとに、アプリを開き直さなくても AI を使えるように。
   */
  recheck(): void {
    if (this.probe && this.parseApi && this.started && this.statusValue === 'none') void this.probeServer(this.parseApi);
  }

  /** サーバーに、AI で読めるか（鍵があるか）を聞く。届かない・形が違う・時間切れは 'none'（ルールだけで読む）。 */
  private async probeServer(url: string): Promise<void> {
    const d = device();
    if (d) {
      const got = await postFromDevice(() => d.request(url, { method: 'GET', timeoutMs: PROBE_TIMEOUT_MS }), PROBE_TIMEOUT_MS);
      if (this.statusValue === 'blocked') return;
      this.setStatus('answer' in got && isRecord(got.answer) && got.answer.llm === true ? 'server' : 'none');
      return;
    }
    if (typeof fetch !== 'function') {
      this.setStatus('none');
      return;
    }
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), PROBE_TIMEOUT_MS) : null;
    try {
      const res = await fetch(url, { method: 'GET', cache: 'no-store', signal: ctl?.signal });
      const data: unknown = res.ok ? await res.json() : null;
      if (this.statusValue === 'blocked') return;
      this.setStatus(isRecord(data) && data.llm === true ? 'server' : 'none');
    } catch {
      if (this.statusValue !== 'blocked') this.setStatus('none');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /** 書き込み（「@きめとく」を除いた本文）を AI で読み取る。失敗してもルールに戻れるように、例外は投げない。 */
  async read(text: string, state: AppState, catalog: Catalog): Promise<AiReading> {
    if (this.statusValue === 'claude' && this.sample) return this.readWithClaude(text, state, catalog);
    if (this.statusValue === 'server' && this.parseApi) return this.readWithServer(text, state, catalog);
    return BY_RULES;
  }

  private async readWithClaude(text: string, state: AppState, catalog: Catalog): Promise<AiReading> {
    const got = await this.askClaude(buildAiInstruction(maskNames(text, state.household.members), state, catalog), { modelTier: 'quick' });
    if ('answer' in got) return readCommands(got.answer, state, catalog);
    if (got.miss === 'expired') {
      // 見ている人がログインし直す必要がある（知らせて、操作は残す。自分では再試行しない）。
      // AI は止めない（ログインし直せば、次の書き込みで読める）。続けて切れているあいだは、知らせは1回だけ。
      const told = this.expiredTold;
      this.expiredTold = true;
      return told ? BY_RULES : { ...BY_RULES, notice: SESSION_EXPIRED_NOTICE };
    }
    this.expiredTold = false;
    if (got.miss === 'blocked') return { ...BY_RULES, notice: 'この画面では AI を使えないため、ルールで読み取りました。' };
    if (got.miss === 'limited') return { ...BY_RULES, notice: 'AI が混み合っているため、ルールで読み取りました。' };
    return BY_RULES;
  }

  private async readWithServer(text: string, state: AppState, catalog: Catalog): Promise<AiReading> {
    if (!this.parseApi) return BY_RULES;
    const got = await postJson(this.parseApi, serverParseBody(text, state), READ_TIMEOUT_MS);
    if (!('answer' in got) || !isRecord(got.answer) || got.answer.source !== 'llm') return BY_RULES;
    return readCommands(got.answer, state, catalog);
  }

  /**
   * 「今週のおすすめ」の料理を AI に選んでもらう（ボタンを押したときに1回だけ。再試行しない）。答えは確かめていない値なので、
   * 画面が readOsusumePlans・readOsusumeChanges で読み、エンジンが家族と予算に合うかを確かめてから使う。例外は投げない。
   * 待つのをやめるときは、signal を止める。Claude に頼むときは、ここで時間切れを作らない（見ている人が、Claude を使ってよいかの
   * 確認を読んでいる時間まで数えてしまう。長すぎる頼みごとは、claude.ai のほうで終わる）。
   */
  async suggest(req: OsusumeAiRequest, catalog: Catalog, signal?: AbortSignal): Promise<AiAnswer> {
    if (signal?.aborted) return { miss: 'cancelled' };
    if (this.statusValue === 'claude') {
      const { system, user } = osusumeAiPrompt(req, catalog);
      // 料理を選んで理由を書くのは、いちばん軽いモデル（quick）には向かない。
      return this.askClaude(`${system}\n\n${user}`, { modelTier: 'default', signal });
    }
    if (this.statusValue === 'server' && this.osusumeApi) return postJson(this.osusumeApi, req, SUGGEST_TIMEOUT_MS, signal);
    return { miss: 'none' };
  }

  /** 見ている人の Claude に1回だけ頼む（再試行しない）。使えなくなったら、この表示中は止める。例外は投げない。 */
  private async askClaude(input: string, options: SampleOptions): Promise<AiAnswer> {
    if (!this.sample) return { miss: 'none' };
    try {
      const answer = await this.sample.json(input, options);
      this.expiredTold = false;
      return { answer };
    } catch (e) {
      const code = isRecord(e) && typeof e.code === 'string' ? e.code : '';
      if (options.signal?.aborted || code === 'cancelled') return { miss: 'cancelled' };
      if (code === 'session_expired') return { miss: 'expired' };
      if (BLOCKING_CODES.has(code)) {
        this.sample = null;
        this.setStatus('blocked');
        return { miss: 'blocked' };
      }
      // invalid_json・refused・empty_completion・upstream_error など：この1回は AI なしで進める。
      return { miss: code === 'rate_limited' ? 'limited' : 'none' };
    }
  }
}

const BY_RULES: AiReading = { commands: null, source: 'rules' };

/** AI の答えを、検証した命令にする。1件も残らなければ、ルールで読む。 */
function readCommands(answer: unknown, state: AppState, catalog: Catalog): AiReading {
  const commands = validateCommands(state, catalog, checkMemberRefs(toParsedCommands(answer), state.household.members));
  return commands.length > 0 ? { commands, source: 'ai' } : BY_RULES;
}

/**
 * サーバー（/api/parse）に送る本文。家族の名前は端末の外に出さない：本文の名前は、ここで member の id に置き換え
 * （maskNames。サーバーの maskNicknames と同じ決まり）、メンバーは id・年齢帯・続柄だけを送る（名前の欄にも id を入れる）。
 * 除外（アレルギーなど）・献立・在庫は送らない（サーバーは読み取りに使わない）。
 */
export function serverParseBody(
  text: string,
  state: AppState,
): { text: string; today: ISODate; members: { id: string; nickname: string; ageBand: Member['ageBand']; role?: Member['role'] }[] } {
  const members = state.household.members;
  return {
    text: maskNames(text, members),
    today: state.today,
    members: members.map((m) => ({ id: m.id, nickname: m.id, ageBand: m.ageBand, ...(m.role ? { role: m.role } : {}) })),
  };
}

// ---------------------------------------------------------------------------
// おまかせ：ルールで読めたか
// ---------------------------------------------------------------------------

/**
 * エンジンの返事（conversation.ts の showUnknown）の書き出し：ルールで読めなかったとき。エンジンの UNREADABLE_REPLY と同じもの
 * （試用の記録が「読み取れなかった書き込み」を数えるときも、この書き出しで見分ける）。
 */
export const RULES_UNREAD_REPLY = UNREADABLE_REPLY;

/** 同じく、あいさつ・お礼への短い返事の書き出し。 */
export const SMALL_TALK_REPLIES = ['どういたしまして。', 'はい。献立はこのまま進めます。'];

/** あいさつ・お礼だけの書き込みとみなす長さ（これより長いと、ほかの用件が入っているかもしれないので AI に頼む）。 */
const SMALL_TALK_MAX = 12;

/** 「@きめとく」と前後の空白・終わりの記号を除いた本文の長さ。 */
function bodyLength(text: string): number {
  const body = text
    .normalize('NFKC')
    .replace(/^\s*@きめとく/u, '')
    .replace(/\s+/gu, '')
    .replace(/[!！?？。、.,〜~ー]+$/u, '');
  return [...body].length;
}

/**
 * おまかせのとき、ルールで読めた書き込みか（読めたら AI に送らない。利用者の Claude の利用枠を使うので、呼ぶ回数を抑える）。
 * エンジン（handleUserText）がルールで読むものと同じにする：
 * 1. parseMessage で命令が読めた。
 * 2. 前日の確認への答え（「作った」「作らなかった」「昨日は無理だった」）。エンジンが記録する（短い答えだけを読む）。
 *    AI に送ると、読みちがい（「昨日は無理だった」を今日のこと）で、今日の献立が変わることがある。
 * 3. あいさつ・お礼（「ありがとう」）。短い書き込みだけ。長いと、ほかの用件が入っているかもしれない。
 * handleUserText は純粋関数なので、ルールだけで処理したらどう返すかを試して決める（state は変えない）。
 * senderId：送る人（画面の「送る人」）。人を書かない「明日飲み会」は、送る人の欠席としてルールで読める。
 */
export function readableByRules(state: AppState, catalog: Catalog, text: string, senderId?: string): boolean {
  const sender = senderId || undefined;
  const parsed = parseMessage(text, { today: state.today, members: state.household.members, catalog, senderId: sender });
  if (parsed.some((c) => c.type !== 'unknown')) return true;
  const first = handleUserText(state, catalog, text, undefined, { senderId: sender }).replies[0]?.text ?? '';
  if (!first || first.startsWith(RULES_UNREAD_REPLY)) return false;
  if (SMALL_TALK_REPLIES.some((r) => first.startsWith(r))) return bodyLength(text) <= SMALL_TALK_MAX;
  return true;
}

/**
 * AI に見せた member の id（member_2 など）。AI が書き方を変えたもの（「member-2」「member 2」「member２」「メンバー2」）も
 * 同じ id とみなす（全角は NFKC でそろえてから見る）。
 */
const MEMBER_ID = /(?:member|メンバー)[\s_\-‐－ー・]*(\d+)/giu;

/** 数字のない「member」「メンバー」も、AI が id を書きかけたもの（名前ではないので、返事に出さない）。 */
const MEMBER_WORD = /member|メンバー/iu;

/**
 * 書いた人自身を指す語（エンジンの parser の SELF_WORDS と、そのかな書き）。AI は「id がない言い方は、その語をそのまま」
 * memberRef に入れるので、「あさって俺おらん」は memberRef「俺」で返ってくる。
 */
const SELF_REFS = ['わたし', '私', 'あたし', 'わたくし', '自分', 'じぶん', '僕', 'ぼく', '俺', 'おれ'];

/** 語の比べ方：NFKC・前後の空白なし・カタカナはひらがな（「ワタシ」「オレ」も同じ語）。 */
function refKey(s: string): string {
  return toHiragana(s.normalize('NFKC').trim());
}

/** memberRef が、書いた人自身を指す語か（「わたし」「俺」「自分」など。ほかの語を含まないとき）。 */
function isSelfRef(memberRef: string): boolean {
  const key = refKey(memberRef);
  return SELF_REFS.some((w) => refKey(w) === key);
}

/**
 * 欠席の memberRef に書かれた member の id を確かめる。AI には名前の代わりに id だけを見せているので：
 * - 家族にいない id（member_9 など）は読みちがい。その欠席は使わない（そのまま渡すと、返事に「member_9」が出る）。
 *   書き方を変えた id（「member-9」「メンバー9」）や、数字のない「member」も同じ（見ている人は、この語を書いていない）。
 * - id がいくつか書かれていたら（「member_2とmember_3」）、1人ずつの欠席に分ける（エンジンは id を1つずつ読む）。
 *   書いた人自身の語も一緒なら（「俺とmember_3」）、その語の欠席も残す（送る人の欠席にするのは withSender）。
 * id のない言い方（「夫」「みんな」など）は、そのままエンジンに渡す。
 */
export function checkMemberRefs(commands: ParsedCommand[], members: Pick<Member, 'id'>[]): ParsedCommand[] {
  const known = new Set(members.map((m) => m.id));
  return commands.flatMap((c): ParsedCommand[] => {
    if (c.type !== 'absence') return [c];
    const ref = c.memberRef.normalize('NFKC');
    const ids = [...new Set([...ref.matchAll(MEMBER_ID)].map((m) => `member_${m[1]}`))];
    if (ids.length === 0) return MEMBER_WORD.test(ref) ? [] : [c];
    if (ids.some((id) => !known.has(id))) return [];
    const self = ref
      .replace(MEMBER_ID, ' ')
      .split(/[\s、,・と&＆]+|および|及び/u)
      .find((w) => w && isSelfRef(w));
    return [...ids.map((id) => ({ ...c, memberRef: id })), ...(self ? [{ ...c, memberRef: self }] : [])];
  });
}

/**
 * 書いた人自身の欠席（AI の memberRef が「わたし」「俺」「自分」など）を、送る人（画面の「送る人」）の欠席にする。
 * ルール（parseMessage）と「誰が食べませんか？」への答えは、エンジンが送る人にしている。AI の結果をそのまま渡すと、
 * エンジンは続柄が「わたし」の人（デモではママ）と読むので、パパが「あさって俺おらんわ」と書くとママの欠席になる。
 * 送る人がわからない（空）ときは、そのまま（エンジンの決まり：続柄が「わたし」の人）。
 */
export function withSender(commands: ParsedCommand[], senderId: string | undefined): ParsedCommand[] {
  if (!senderId) return commands;
  return commands.map((c) => (c.type === 'absence' && isSelfRef(c.memberRef) ? { ...c, memberRef: senderId } : c));
}

/**
 * AI の show_today・show_shopping に日付がない（AI が日付を落とした・表にない形で書いて検証で外れた）とき、ルールが同じ
 * 書き込みを、同じ命令1つだけ、日付つきで読めていれば、その日付を使う（「明日の夕飯なに？」に今日の献立を返さない）。
 * ルールが日付を決めかねた書き込み（「明日と明後日の夕飯は？」は週の献立）や、今日の分（日付なし）には足さない。
 */
export function withRuleDates(commands: ParsedCommand[], rules: ParsedCommand[]): ParsedCommand[] {
  return commands.map((c) => {
    if ((c.type !== 'show_today' && c.type !== 'show_shopping') || c.date) return c;
    const same = rules.filter((r) => r.type === c.type);
    const r = same.length === 1 ? same[0] : undefined;
    return r && (r.type === 'show_today' || r.type === 'show_shopping') && r.date ? { ...c, date: r.date } : c;
  });
}

/**
 * AI の結果を、エンジン（handleUserText）に渡す前に、画面だけが知っていることで整える。
 * 1. 送る人：書いた人自身の欠席は、送る人の欠席にする（withSender）。
 * 2. 日付：見るだけの命令で AI が日付を落としたら、ルールの日付を使う（withRuleDates）。
 * state は書き込みを処理する直前の状態、text は「@きめとく」つきの書き込み。
 */
export function prepareAiCommands(
  state: AppState,
  catalog: Catalog,
  text: string,
  commands: ParsedCommand[],
  senderId?: string,
): ParsedCommand[] {
  const sender = senderId && state.household.members.some((m) => m.id === senderId) ? senderId : undefined;
  const rules = parseMessage(text, { today: state.today, members: state.household.members, catalog, senderId: sender });
  return withRuleDates(withSender(commands, sender), rules);
}

// ---------------------------------------------------------------------------
// 送る前の下ごしらえ（純粋関数）
// ---------------------------------------------------------------------------

const toHiragana = (s: string): string => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const toKatakana = (s: string): string => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

/**
 * 名前として置き換えてよいか。エンジン（parser の名前の照合）が名前として読むものと同じにする：
 * 1文字の名前は、かな（ひらがな・カタカナ）でないとき（漢字・英字など）だけ。
 * かな1文字は、ほかの言葉の一部（「ゆでたまご」の「ゆ」）に当たりやすく、エンジンも名前として読まない。
 * 英字1文字（「K」）はエンジンが名前として読むので、置き換えないと AI に名前が渡る。
 */
function usableNickname(nickname: string): boolean {
  const base = nickname.normalize('NFKC').trim();
  if (!base) return false;
  if ([...base].length > 1) return true;
  return /[^぀-ゟ]/u.test(toHiragana(base));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 名前のかなを含む、よくある言葉。名前として置き換えない（置き換えると、AI が書き込みを読めなくなる）。
 * 「ママ」「パパ」と当たりやすいもの：「そのまま」「このまま」「生のまま」「冷凍したまま」「読んだまま」「ないまま」「わがまま」。
 * ひらがな（とよく使うカタカナ）で書いたときだけ。「うちのママ」のようにカタカナで書いた名前は置き換える。
 */
const COMMON_WORDS = ['のまま', 'たまま', 'だまま', 'いまま', 'わがまま', 'ワガママ'];

/**
 * 本文に出てくるメンバーのニックネームを、長い順に member の id に置き換える（AI に家族の名前を送らないため）。
 * サーバーの maskNicknames（server/llm.ts）と同じ考え方：
 * - 本文は NFKC にそろえる（全角英数・半角カナのゆれをなくす。そろえた文をそのまま送る）。
 * - ひらがな・カタカナの書き分け（「ゆい」「ユイ」）と、英字の大文字・小文字も置き換える（エンジンが同じ人とみなす表記）。
 * - 1文字のニックネームは、かなでないとき（漢字・英字など）だけ置き換える（エンジンの名前の照合と同じ）。
 * 1回の置き換えで済ませるので、短い名前が、置き換えた id の中に当たることはない。
 * 名前のかなを含む、よくある言葉は置き換えない：COMMON_WORDS（「そのまま」など）と、すぐ後に「っと」が続くもの
 * （「ぱぱっと」「パパッと」。名前のすぐ後に「っと」は続かない）。それ以外で、名前のかなを含む言葉は置き換わることがある
 * （名前を送らないことを先にする）。
 */
export function maskNames(text: string, members: Pick<Member, 'id' | 'nickname'>[]): string {
  const source = text.normalize('NFKC');
  const idByWord = new Map<string, string>();
  for (const m of members) {
    if (!usableNickname(m.nickname)) continue;
    const base = m.nickname.normalize('NFKC').trim();
    for (const word of [base, toHiragana(base), toKatakana(base)]) {
      const key = word.toLowerCase();
      if (!idByWord.has(key)) idByWord.set(key, m.id);
    }
  }
  if (idByWord.size === 0) return source;
  // 同じ位置からは長いほうが先に当たる。よくある言葉（そのまま返す）も、名前と同じ並びに入れる（名前そのものなら名前を先にする）。
  const keep = new Set(COMMON_WORDS.filter((w) => !idByWord.has(w.toLowerCase())));
  const alternatives = [
    ...[...keep].map((w) => ({ word: w, re: escapeRegExp(w) })),
    ...[...idByWord.keys()].map((w) => ({ word: w, re: `${escapeRegExp(w)}(?![っッ]と)` })),
  ].sort((a, b) => [...b.word].length - [...a.word].length);
  const pattern = new RegExp(alternatives.map((a) => a.re).join('|'), 'giu');
  return source.replace(pattern, (hit) => (keep.has(hit) ? hit : (idByWord.get(hit.toLowerCase()) ?? hit)));
}

/** 今日から days 日分の日付と曜日の表（例：'2026-11-09(月) 今日・今週'）。 */
export function dateTable(today: ISODate, days = 14): string[] {
  const thisWeek = weekStartOf(today);
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(today, i);
    const ws = weekStartOf(d);
    const week = ws === thisWeek ? '今週' : ws === addDays(thisWeek, 7) ? '来週' : '再来週';
    const rel = i === 0 ? '今日' : i === 1 ? '明日' : i === 2 ? 'あさって' : '';
    out.push(`${d}(${WEEKDAY_JA[weekdayOf(d)]}) ${[rel, week].filter(Boolean).join('・')}`);
  }
  return out;
}

const COMMAND_TYPES = [
  'show_week',
  'show_today',
  'show_shopping',
  'today_impossible',
  'want_alternatives',
  'absence',
  'sale',
  'out_of_stock',
  'have',
  'request',
  'help',
] as const;
type CommandType = (typeof COMMAND_TYPES)[number];

/** AI に渡す1つの文字列（指示・データ・出力の形をすべて入れる。AI は前の会話を覚えていない）。 */
export function buildAiInstruction(maskedText: string, state: AppState, catalog: Catalog): string {
  const members = state.household.members.map((m) =>
    JSON.stringify({ id: m.id, ageBand: m.ageBand, role: m.role ?? null }),
  );
  const ingredients = catalog.ingredients.map(
    (i) => `${i.id}：${i.name}${i.aliases.length > 0 ? `（${i.aliases.join('、')}）` : ''}`,
  );
  // 世帯が自由入力した料理名にも名前が入りうるので、置き換えてから入れる。
  const dishes = [
    ...catalog.dishes.map((d) => `${d.id}：${d.name}`),
    ...state.household.customDishes.map((d) => `${d.id}：${maskNames(d.name, state.household.members)}`),
  ];
  const proteins = (Object.keys(PROTEIN_LABEL) as Protein[]).map((p) => `${p}（${PROTEIN_LABEL[p]}）`).join('、');
  const genres = (Object.keys(GENRE_LABEL) as Genre[]).map((g) => `${g}（${GENRE_LABEL[g]}）`).join('、');
  const example =
    '{"commands":[{"type":"absence","date":"YYYY-MM-DD","memberRef":"member_2","ingredientId":null,"dishId":null,"protein":null,"genre":null,"cancel":null,"question":null,"frozen":null}]}';

  return [
    'あなたは、家族の夕食の献立アプリ「きめとく」で、家族の書き込みをアプリの命令に直す係です。',
    '下の「書き込み」を読み、「命令の種類」から当てはまるものを選んで、JSON だけを返してください。説明の文は書かないでください。',
    '',
    '# 日付の表（date はこの表の YYYY-MM-DD から選ぶ。自分で計算しない）',
    ...dateTable(state.today),
    '',
    '# 家族（名前は member の id に置き換えてある）',
    ...members,
    'memberRef には、書き込みに出てくる member の id（例：member_2）を入れる。id がなく「夫」「妻」「子ども」「上の子」「みんな」などの言い方なら、その語をそのまま入れる。',
    '',
    '# 命令の種類（type）',
    '- show_week：今週の献立を見たい',
    '- show_today：今日（またはある1日）の夕食を知りたい（date は任意。今日以外の日なら入れる。「明日の夕飯なに？」→ 明日）。作り方・レシピ・材料を知りたいときも（「麻婆豆腐の作り方」のように料理で聞かれたら dishId）',
    '- show_shopping：買い物リストを見たい（date は任意。ある日の買い物なら入れる。「明日何買えばいい？」→ 明日）',
    '- today_impossible：今日は作れない、疲れた、ラクしたい（今日の分）。人を書かない「今日はいらない」は today_impossible にしない',
    '- want_alternatives：その日の料理を別のにしたい（date は任意。「キーマカレー飽きた」のように料理で指したら dishId）',
    '- absence：その日の夕食を食べない人がいる（飲み会、出張、外食など。date と memberRef が必要。日付がなければ今日）。食べないと伝えていた人が、やはり食べる（欠席の取り消し）なら cancel を true（「金曜はみんないる」「金曜はやっぱり家で食べる」「金曜の外食なくなった」→ memberRef は「みんな」、cancel を true）',
    '- absence を出さないとき：「塾」「部活」「残業」「帰りが遅い」のように遅くなるだけで「いらない」「食べない」「食べてくる」と書いていない。「〜かも」「未定」のように、まだ決まっていない。誰が食べないか書いていない（「明日飲み会」「今日はいらない」。memberRef を推測で埋めない）',
    '- sale：食材が安い、特売（ingredientId が必要）',
    '- out_of_stock：食材が切れた、ない（ingredientId が必要）',
    '- have：食材を買った、ある、もらった（ingredientId が必要）。冷凍したなら frozen を true',
    '- out_of_stock・have で、在庫を聞いているだけ（「豆腐あったっけ？」）、買ってきてと頼んでいる（「豆腐買ってきて」）、仮定（「卵が切れたら」）、打ち消し（「卵は切れてない」）なら question を true（在庫は変えない）',
    '- request：その日に食べたい料理、たんぱく源、和洋中（date は任意。dishId・protein・genre・ingredientId のどれか1つ以上が必要。食材を名指ししたら ingredientId）',
    '- help：使い方を知りたい',
    '1つの書き込みに複数の命令があってもよい。当てはまるものがなければ {"commands":[]} を返す。',
    '過ぎたことを話しているだけの文（「昨日は無理だった」）、打ち消し（「今日は無理じゃない」）、仮定（「無理なら」）では、today_impossible・want_alternatives・absence を出さない。',
    '「来週」「来月」「月末」「お盆」「連休」のように、日を決められない時期だけを書いた用件（「来週は無理」「月末は外食」「来週の外食なくなった」）は、今日のことにしない。その用件の命令は出さない（アプリが日付を聞く）。',
    '',
    `# たんぱく源（protein）：${proteins}`,
    `# 和洋中（genre）：${genres}`,
    '',
    '# 食材（ingredientId：名前（別名））',
    ...ingredients,
    '',
    '# 料理（dishId：名前）',
    ...dishes,
    '',
    '# 出力の形（JSON だけ。使わない項目は null。1行の例）',
    example,
    '',
    '# 書き込み',
    maskedText,
  ].join('\n');
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

/** AI の出力（{commands:[...]}、null の項目つき）を ParsedCommand にする。検証は validateCommands で行う。 */
export function toParsedCommands(raw: unknown): ParsedCommand[] {
  const list: unknown[] = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.commands) ? raw.commands : [];
  const out: ParsedCommand[] = [];
  for (const item of list) {
    if (!isRecord(item) || typeof item.type !== 'string') continue;
    if (!(COMMAND_TYPES as readonly string[]).includes(item.type)) continue;
    const type = item.type as CommandType;
    switch (type) {
      case 'show_today':
      case 'show_shopping': {
        // 日付があれば、その日の献立・買い物（「明日の夕飯なに？」）。料理で聞かれたら、その料理の日（「麻婆豆腐の作り方」）。
        // 日付と料理の検証は validateCommands で行う（今日なら外す）。
        const date = str(item.date);
        const dishId = type === 'show_today' ? str(item.dishId) : undefined;
        out.push({ type, ...(date ? { date } : {}), ...(dishId ? { dishId } : {}) });
        break;
      }
      case 'show_week':
      case 'today_impossible':
      case 'help':
        out.push({ type });
        break;
      case 'want_alternatives': {
        const date = str(item.date);
        const dishId = str(item.dishId);
        out.push({ type, ...(date ? { date } : {}), ...(dishId ? { dishId } : {}) });
        break;
      }
      case 'absence': {
        const date = str(item.date);
        const memberRef = str(item.memberRef);
        if (date && memberRef) out.push({ type, date, memberRef, ...(item.cancel === true ? { cancel: true } : {}) });
        break;
      }
      case 'sale': {
        const ingredientId = str(item.ingredientId);
        if (ingredientId) out.push({ type, ingredientId });
        break;
      }
      case 'out_of_stock': {
        const ingredientId = str(item.ingredientId);
        if (ingredientId) out.push({ type, ingredientId, ...(item.question === true ? { question: true } : {}) });
        break;
      }
      case 'have': {
        const ingredientId = str(item.ingredientId);
        if (ingredientId) {
          out.push({
            type,
            ingredientId,
            ...(item.question === true ? { question: true } : {}),
            ...(item.frozen === true ? { frozen: true } : {}),
          });
        }
        break;
      }
      case 'request': {
        const cmd: Extract<ParsedCommand, { type: 'request' }> = { type };
        const date = str(item.date);
        const dishId = str(item.dishId);
        const protein = str(item.protein);
        const genre = str(item.genre);
        const ingredientId = str(item.ingredientId);
        if (date) cmd.date = date;
        if (dishId) cmd.dishId = dishId;
        if (protein) cmd.protein = protein as Protein;
        if (genre) cmd.genre = genre as Genre;
        if (ingredientId) cmd.ingredientId = ingredientId;
        out.push(cmd);
        break;
      }
    }
  }
  return out;
}
