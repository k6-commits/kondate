// 「今週のおすすめ」の料理を LLM に選んでもらう。説明の文と、答えの読み方は src/engine/osusume-ai.ts（デモ版の画面と同じもの）。
// - 受け取るのは、料理の id・年齢の区分・予算などだけ（名前・アレルギー・自由な説明の文は受け取らない。osusume-api.ts で確かめる）。
// - 選んだ料理が合うか（アレルギー・予算・日持ち）は、画面のアプリが確かめて組み立てる。ここでは、送られた一覧にない料理を落とすだけ。
// - 断られた・読めない・時間切れは null（画面は、計算で作った案を見せる）。理由の語だけをログに出す（本文は出さない）。
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import {
  WEEKDAY_JA,
  osusumeAiPrompt,
  readOsusumeChanges,
  readOsusumePlans,
  type Catalog,
  type OsusumeAiChanges,
  type OsusumeAiPlans,
  type OsusumeAiRequest,
} from '../src/engine/index';
import { DEFAULT_MODEL, FALLBACK_BETA, callWithin, supportsFallbacks, type LlmCallOptions } from './llm';
import { silentLogger, type Logger } from './log';

/**
 * 出力の上限。答えの JSON は300〜600トークンほど。考える分（思考のトークンも max_tokens に数える。effort は low）に余裕をとる
 * （課金は使った分だけ）。
 */
export const OSUSUME_MAX_TOKENS = 6_000;
/** 1回の呼び出しの上限と、再試行を含む全体の上限。Netlify の関数の上限（60秒）と、画面の上限（30秒）より短くする。 */
export const OSUSUME_TIMEOUT_MS = 20_000;
export const OSUSUME_TOTAL_TIMEOUT_MS = 25_000;

const THEMES = ['world', 'save', 'quick'] as const;

export const OsusumePlansSchema = z.object({
  plans: z.array(
    z.object({
      theme: z.enum(THEMES).describe('案の種類'),
      dishes: z.array(z.string()).describe('選んだ料理の id。すすめたい順'),
      reason: z.string().describe('その案を選んだ理由。やさしい日本語で1文（15〜35字）'),
    }),
  ),
});

export const OsusumeChangesSchema = z.object({
  changes: z.array(
    z.object({
      day: z.enum(WEEKDAY_JA).describe('替える日の曜日'),
      dish: z.string().describe('新しい主菜の id'),
    }),
  ),
  reply: z.string().describe('何をどう考えて替えたか。やさしい日本語で1文（15〜40字）'),
});

/** 出力を JSON として読む。形はエンジンの readOsusumePlans・readOsusumeChanges が確かめる（少し違っても読む）。例外は出さない。 */
export function readJson(content: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(content) as unknown };
  } catch {
    return { ok: false };
  }
}

function formatOf(schema: z.ZodType) {
  const { type, schema: json } = zodOutputFormat(schema);
  return { type, schema: json, parse: readJson };
}
const PLANS_FORMAT = formatOf(OsusumePlansSchema);
const CHANGES_FORMAT = formatOf(OsusumeChangesSchema);

/** beta.messages.parse に渡すパラメータ。料理の一覧は毎回変わるので、プロンプトキャッシュは使わない。 */
export function buildOsusumeRequest(req: OsusumeAiRequest, catalog: Catalog, model: string) {
  const { system, user } = osusumeAiPrompt(req, catalog);
  return {
    model,
    max_tokens: OSUSUME_MAX_TOKENS,
    system,
    messages: [{ role: 'user' as const, content: user }],
    output_config: { format: req.mode === 'plans' ? PLANS_FORMAT : CHANGES_FORMAT, effort: 'low' as const },
    ...(supportsFallbacks(model) ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
  };
}

export type OsusumeLlmRequest = ReturnType<typeof buildOsusumeRequest>;

/** beta.messages.parse を持つもの（Anthropic のクライアント。テストではモック）。 */
export interface OsusumeClient {
  beta: {
    messages: {
      parse(params: OsusumeLlmRequest, options: LlmCallOptions): PromiseLike<{
        stop_reason: string | null;
        stop_details?: { category?: string | null } | null;
        parsed_output: ReturnType<typeof readJson> | null;
      }>;
    };
  };
}

export type OsusumeLlmAnswer = OsusumeAiPlans | OsusumeAiChanges;

export interface OsusumeChooser {
  readonly model: string;
  /** 選んだ料理。使える答えがなければ null（例外は投げない）。 */
  choose(req: OsusumeAiRequest): Promise<OsusumeLlmAnswer | null>;
}

export function createOsusumeChooser(opts: { client: OsusumeClient; catalog: Catalog; model?: string; logger?: Logger; totalTimeoutMs?: number }): OsusumeChooser {
  const model = opts.model?.trim() || DEFAULT_MODEL;
  const logger = opts.logger ?? silentLogger;
  return {
    model,
    async choose(req) {
      const called = await callWithin((options) => opts.client.beta.messages.parse(buildOsusumeRequest(req, opts.catalog, model), options), {
        timeoutMs: OSUSUME_TIMEOUT_MS,
        totalMs: opts.totalTimeoutMs ?? OSUSUME_TOTAL_TIMEOUT_MS,
      });
      if (!called.ok) {
        logger.warn('LLM におすすめを選んでもらえませんでした', { error: called.error });
        return null;
      }
      const { res } = called;
      if (res.stop_reason === 'refusal') {
        logger.warn('LLM がおすすめを断りました', { category: res.stop_details?.category ?? 'none' });
        return null;
      }
      const value = res.parsed_output?.ok ? res.parsed_output.value : null;
      const answer = req.mode === 'plans' ? readOsusumePlans(value, req, opts.catalog) : readOsusumeChanges(value, req, opts.catalog);
      if (!answer) logger.warn('LLM のおすすめを読めませんでした', { stop: res.stop_reason, output: res.parsed_output ? (res.parsed_output.ok ? 'json' : 'invalid_json') : 'none' });
      return answer;
    },
  };
}
