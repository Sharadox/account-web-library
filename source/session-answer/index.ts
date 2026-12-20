/** Never kept by the browser or a cache between: it is this browser's own session. */
const PRIVATE = { "cache-control": "private, no-store" } as const;

/** The request's JSON body: undefined when empty, or the reason it is refused. */
async function bodyOf(request: Request): Promise<{ body: unknown } | null> {
  const text = await request.text();
  if (text === "") return { body: undefined };
  try {
    return { body: JSON.parse(text) as unknown };
  } catch {
    return null;
  }
}

/**
 * Answers one of the account site's session routes (`REMOTE_ACCOUNT_PATH`), which the domain's other sites call from
 * the browser with its cookies (one sign-in for the whole domain). Only `origins` may: the exact origins of the
 * domain's sites on this deployment's environment (another environment's site never reads this one's session), the
 * account site's own included. A read (GET) from one of them gets CORS headers for that origin with credentials; a
 * read without an Origin is the account site's own. A change (POST) must come from one of them, Origin and all
 * (browsers always send it), which refuses cross-site requests forging it; its body is JSON sent as plain text (no
 * preflight). Anything else is refused with 403 and nothing more. Never cached.
 *
 * @example
 * export const GET = (request: Request) => answerSession(request, companyOrigins(), () => readSessionState());
 */
export async function answerSession(
  request: Request,
  origins: readonly string[],
  answer: (body: unknown) => Promise<unknown>,
): Promise<Response> {
  const origin = request.headers.get("origin");
  const change = request.method !== "GET" && request.method !== "HEAD";
  const allowed = origin === null ? !change : origins.includes(origin);
  const body = allowed && change ? await bodyOf(request) : { body: undefined };
  if (!allowed || body === null) return new Response(null, { status: 403, headers: PRIVATE });
  const cors: Record<string, string> =
    origin === null ? {} : { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" };
  return Response.json(await answer(body.body), { headers: { ...PRIVATE, ...cors, vary: "Origin" } });
}
