import { expect, test } from "vitest";
import {
  ROUTE_STATUS,
  corsHeaders,
  done,
  readRouteBody,
  readRouteTexts,
  refused,
  routeResponse,
} from "@sharadox/account-web-library/route-answer";

test("a result and its status: done 200, each refusal its own, 422 otherwise; never cached; Retry-After when told", async () => {
  const ok = routeResponse(done({ a: 1 }), { vary: "Origin" });
  expect([ok.status, await ok.json(), ok.headers.get("cache-control"), ok.headers.get("vary")]).toEqual([
    200,
    { status: "done", result: { a: 1 } },
    "private, no-store",
    "Origin",
  ]);
  expect(routeResponse(refused("input")).status).toBe(400);
  expect(routeResponse(refused("access")).status).toBe(401);
  expect(routeResponse(refused("origin")).status).toBe(403);
  expect(routeResponse(refused("route")).status).toBe(404);
  expect(routeResponse(refused("method")).status).toBe(405);
  expect(routeResponse(refused("exists")).status).toBe(422);
  const limited = routeResponse(refused("rate-limit", 30));
  expect([limited.status, limited.headers.get("retry-after"), await limited.json()]).toEqual([
    429,
    "30",
    { status: "refused", reason: "rate-limit", retryAfterSeconds: 30 },
  ]);
  expect(ROUTE_STATUS.authentication).toBe(403);
  // An Application not open yet refuses every other account: forbidden, nothing more said.
  expect([routeResponse(refused("closed")).status, ROUTE_STATUS.closed]).toEqual([403, 403]);
});

test("bodies: JSON objects only (empty is {}), a GET's query, and the texts a route needs", async () => {
  const post = (body: string) => new Request("https://example.com/api/x", { method: "POST", body });
  expect(await readRouteBody(post(""))).toEqual({});
  expect(await readRouteBody(post('{"a":"b"}'))).toEqual({ a: "b" });
  expect(await readRouteBody(post("[]"))).toBeUndefined();
  expect(await readRouteBody(post("null"))).toBeUndefined();
  expect(await readRouteBody(post("{nope"))).toBeUndefined();
  expect(await readRouteBody(new Request("https://example.com/api/x?identifier=ana"))).toEqual({ identifier: "ana" });
  expect(readRouteTexts({ a: "1", b: "2" }, "a", "b")).toEqual({ a: "1", b: "2" });
  expect(readRouteTexts({ a: "1", b: 2 }, "a", "b")).toBeUndefined();
});

test("CORS only for an allowed origin, with the cookies", () => {
  expect(corsHeaders("https://a.example", ["https://a.example"])).toEqual({
    "access-control-allow-origin": "https://a.example",
    "access-control-allow-credentials": "true",
    vary: "Origin",
  });
  expect(corsHeaders("https://b.example", ["https://a.example"])).toEqual({});
  expect(corsHeaders(null, ["https://a.example"])).toEqual({});
});
