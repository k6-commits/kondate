// 画面から呼ぶ口（/api/parse・/api/osusume）に共通の、受け取り方と返し方（Web 標準の Request / Response）。

const NO_STORE = { 'cache-control': 'no-store' };

/** JSON の返事（キャッシュさせない）。 */
export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** Content-Type が application/json か（charset などの付いたものも可）。 */
export function isJsonContentType(header: string | null | undefined): boolean {
  return (header ?? '').split(';')[0].trim().toLowerCase() === 'application/json';
}

export interface JsonPostRules {
  /** 本文の大きさの上限。 */
  maxBytes: number;
  /** AI が使えるか（鍵があるか）。使えなければ、本文を読む前に 503 で断る。 */
  ready: () => boolean;
}

/**
 * POST の本文（JSON）を読む。AI を呼ぶ前に断るもの：POST でない 405、ほかのサイトのページからの呼び出し（Origin が違う）403、
 * JSON でない 415、鍵がない 503、大きすぎる 413、読めない JSON 400。Origin のない呼び出し（ブラウザの外）は通す。
 */
export async function readJsonPost(req: Request, rules: JsonPostRules): Promise<{ body: unknown } | { refused: Response }> {
  const refuse = (error: string, status: number) => ({ refused: json({ error }, status) });
  if (req.method !== 'POST') return refuse('method_not_allowed', 405);
  const origin = req.headers.get('origin');
  if (origin !== null && origin !== new URL(req.url).origin) return refuse('forbidden_origin', 403);
  if (!isJsonContentType(req.headers.get('content-type'))) return refuse('unsupported_media_type', 415);
  if (!rules.ready()) return refuse('llm_unavailable', 503);
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > rules.maxBytes) return refuse('payload_too_large', 413);
  const raw = await req.text();
  if (raw.length > rules.maxBytes) return refuse('payload_too_large', 413);
  try {
    return { body: JSON.parse(raw) as unknown };
  } catch {
    return refuse('invalid_json', 400);
  }
}
