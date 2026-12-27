import type { RouteBody, RouteResult } from "@sharadox/account-web-library/route-answer/type";

/**
 * A route's result.
 *
 * @example
 * return done({ share });
 */
export const done = (result: unknown): RouteResult => ({ status: "done", result });

/**
 * A route's refusal, with the seconds to wait for `rate-limit`.
 *
 * @example
 * return refused("rate-limit", 30);
 */
export const refused = (reason: string, retryAfterSeconds?: number): RouteResult =>
  retryAfterSeconds === undefined ? { status: "refused", reason } : { status: "refused", reason, retryAfterSeconds };

/**
 * The HTTP status of each refusal reason (any other is 422): 400 input, 401 access, 403 not allowed (origin, a
 * Role's refusal, an Application not open yet to the account, a recent Authentication needed, an Application that may not call), 404 no such route, 405 another method, 429 too many.
 *
 * @example
 * ROUTE_STATUS["rate-limit"]; // 429
 */
export const ROUTE_STATUS: Readonly<Record<string, number>> = {
  input: 400,
  access: 401,
  origin: 403,
  application: 403,
  authorization: 403,
  prohibition: 403,
  closed: 403,
  authentication: 403,
  action: 403,
  route: 404,
  method: 405,
  "rate-limit": 429,
};

/**
 * A route's result as JSON (`{ status: "done", result }` or `{ status: "refused", reason }`) with its status, never
 * cached (`private, no-store`), `Retry-After` for a wait, and the headers given (CORS).
 *
 * @example
 * return routeResponse(refused("access"), corsHeaders(origin, origins));
 */
export function routeResponse(result: RouteResult, headers: Record<string, string> = {}): Response {
  const retry: Record<string, string> =
    result.status === "refused" && result.retryAfterSeconds !== undefined
      ? { "retry-after": String(result.retryAfterSeconds) }
      : {};
  return Response.json(result, {
    status: result.status === "done" ? 200 : (ROUTE_STATUS[result.reason] ?? 422),
    headers: { "cache-control": "private, no-store", ...headers, ...retry },
  });
}

/**
 * The CORS headers for an allowed origin, with the cookies (none for another, or none at all).
 *
 * @example
 * const cors = corsHeaders(request.headers.get("origin"), ["https://calendar.sharadox.com"]);
 */
export function corsHeaders(origin: string | null, origins: readonly string[]): Record<string, string> {
  return origin !== null && origins.includes(origin)
    ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" }
    : {};
}

/**
 * The request's JSON object body (empty: `{}`; a GET: its query), or undefined when it isn't one. Sent as plain text
 * or JSON alike, so a browser needs no preflight.
 *
 * @example
 * const body = await readRouteBody(request);
 * if (!body) return routeResponse(refused("input"));
 */
export async function readRouteBody(request: Request): Promise<RouteBody | undefined> {
  if (request.method === "GET") return Object.fromEntries(new URL(request.url).searchParams);
  const text = await request.text();
  if (text === "") return {};
  try {
    const body = JSON.parse(text) as unknown;
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as RouteBody) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The body's texts by name, or undefined when one isn't a text.
 *
 * @example
 * const given = readRouteTexts(body, "passkeyId", "salt");
 */
export function readRouteTexts<Name extends string>(
  body: RouteBody,
  ...names: Name[]
): Record<Name, string> | undefined {
  const values = {} as Record<Name, string>;
  for (const name of names) {
    const value = body[name];
    if (typeof value !== "string") return undefined;
    values[name] = value;
  }
  return values;
}
