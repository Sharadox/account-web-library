/** A key route's answer: done with its result, or refused with the reason (and the wait, for `rate-limit`). */
export type RouteResult =
  { status: "done"; result: unknown } | { status: "refused"; reason: string; retryAfterSeconds?: number };

/** A JSON object body. */
export type RouteBody = Record<string, unknown>;
