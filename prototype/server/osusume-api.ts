// 「今週のおすすめ」を AI に選んでもらう口（/api/osusume）の中身。Netlify の関数（netlify/functions/osusume.ts）で使う。
// - 家族の名前・アレルギー・献立の記録は受け取らない（受け取る形に、入れる所がない）。
// - AI への説明の文は、受け取った id から、サーバーが自分の料理の一覧で作る（自由な文は、書いてもらった希望だけ。長さに上限）。
// - 答え（選んだ料理の id と、ひとこと）は、画面のアプリが確かめて、献立に組み立てる。
import { z } from 'zod';
import { COUNTRIES, OSUSUME_LIMITS, OSUSUME_TEXT_MAX, OSUSUME_THEMES, WEEKDAY_JA, type Catalog, type OsusumeAiRequest } from '../src/engine/index';
import { json, readJsonPost } from './http';
import { errorKind, silentLogger, type Logger } from './log';
import type { OsusumeChooser } from './osusume-llm';

export const MAX_OSUSUME_BYTES = 16 * 1024;

const Id = z.string().regex(/^[a-z0-9_]{1,60}$/);
const Day = z.enum(WEEKDAY_JA);
const Dishes = z.array(Id).max(OSUSUME_LIMITS.dishes);
const Yen = z.number().int().min(0).max(1_000_000);
const Text = z.string().max(OSUSUME_TEXT_MAX);

export const OsusumeRequestSchema = z
  .object({
    mode: z.enum(['plans', 'ask']),
    month: z.number().int().min(1).max(12),
    family: z
      .array(z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), band: z.enum(['adult', 'teen', 'child', 'preschool', 'infant']) }))
      .min(1)
      .max(OSUSUME_LIMITS.family),
    days: z
      .array(z.object({ day: Day, minutes: z.number().int().min(0).max(600) }))
      .min(1)
      .max(OSUSUME_LIMITS.days),
    themes: z.array(z.enum(OSUSUME_THEMES)).max(OSUSUME_THEMES.length),
    count: z.number().int().min(0).max(OSUSUME_LIMITS.days),
    kept: z.array(Id).max(OSUSUME_LIMITS.days),
    budget: Yen.nullable(),
    mainYen: Yen.nullable(),
    countries: z.array(z.enum(COUNTRIES)).max(OSUSUME_LIMITS.countries),
    useUp: z.array(Id).max(OSUSUME_LIMITS.useUp),
    favorites: Dishes,
    dishes: Dishes,
    world: Dishes,
    avoid: Dishes,
    theme: z.enum(OSUSUME_THEMES).nullable(),
    plan: z.array(z.object({ day: Day, dish: z.union([Id, z.literal('')]) })).max(OSUSUME_LIMITS.days),
    text: Text,
    before: z.array(Text).max(OSUSUME_LIMITS.before),
  })
  .refine((r) => (r.mode === 'plans' ? r.themes.length > 0 && r.count > 0 && r.dishes.length + r.world.length > 0 : r.text.trim() !== '' && r.dishes.length > 0));

export interface OsusumeHandlerDeps {
  /** 選んでもらう相手。鍵がなければ null（503。画面は計算で案を作る）。呼ばれるたびに読む。 */
  chooser: () => OsusumeChooser | null;
  catalog: Catalog;
  logger?: Logger;
}

/**
 * Web 標準の Request / Response で動く /api/osusume（Netlify の関数）。POST だけ（使えるかどうかは、/api/parse の GET で聞く。鍵が同じ）。
 * 200：選んだ料理（{ plans } か { changes, reply }）／400：形が違う／502：AI から使える答えがなかった。ほかの断り方は http.ts。
 */
export function createOsusumeHandler(deps: OsusumeHandlerDeps): (req: Request) => Promise<Response> {
  const logger = deps.logger ?? silentLogger;
  return async (req) => {
    try {
      const got = await readJsonPost(req, { maxBytes: MAX_OSUSUME_BYTES, ready: () => deps.chooser() !== null });
      if ('refused' in got) return got.refused;
      const parsed = OsusumeRequestSchema.safeParse(got.body);
      if (!parsed.success) return json({ error: 'invalid_request' }, 400);
      const request: OsusumeAiRequest = parsed.data;
      const answer = await deps.chooser()?.choose(request);
      return answer ? json(answer) : json({ error: 'no_answer' }, 502);
    } catch (e) {
      logger.error('おすすめの選択に失敗しました', { error: errorKind(e) });
      return json({ error: 'internal_error' }, 500);
    }
  };
}
