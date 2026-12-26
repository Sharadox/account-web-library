import { expect, test } from "vitest";
import { oauthResponse } from "@sharadox/account-web-library/oauth-response";

test("JSON that is never stored by caches, with extra headers", async () => {
  const response = oauthResponse({ error: "slow_down" }, 429, { "retry-after": "60" });
  expect(response.status).toBe(429);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("pragma")).toBe("no-cache");
  expect(response.headers.get("content-type")).toBe("application/json");
  expect(response.headers.get("retry-after")).toBe("60");
  expect(await response.json()).toEqual({ error: "slow_down" });
  expect(oauthResponse({}).status).toBe(200);
});
