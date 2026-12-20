import { expect, test, vi } from "vitest";
import { answerSession } from "@sharadox/account-web-library/session-answer";

const ORIGINS = ["https://development.example.com", "https://development.account.example.com"];
const request = (method: string, origin?: string, body?: string) =>
  new Request("https://development.account.example.com/api/session/read", {
    method,
    headers: origin ? { origin } : {},
    body,
  });

test("a site of the domain on the same environment reads it with its cookies: CORS for that origin only, never cached", async () => {
  const response = await answerSession(request("GET", ORIGINS[0]), ORIGINS, async () => ({ unread: 1 }));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ unread: 1 });
  expect(response.headers.get("access-control-allow-origin")).toBe(ORIGINS[0]);
  expect(response.headers.get("access-control-allow-credentials")).toBe("true");
  expect(response.headers.get("vary")).toBe("Origin");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

test("the account site itself reads it without an Origin (a same-origin read), with no CORS headers", async () => {
  const response = await answerSession(request("GET"), ORIGINS, async () => null);
  expect(response.status).toBe(200);
  expect(response.headers.get("access-control-allow-origin")).toBeNull();
});

test("a change is read from its plain text body, and only from a listed origin", async () => {
  const change = vi.fn(async (body: unknown) => body);
  const response = await answerSession(request("POST", ORIGINS[0], '{"account":"a"}'), ORIGINS, change);
  expect(change).toHaveBeenCalledWith({ account: "a" });
  expect(await response.json()).toEqual({ account: "a" });
});

test("refused, saying nothing: another origin (another environment, another domain, plain http), a change without an Origin, a body that isn't JSON", async () => {
  const run = vi.fn(async () => "secret");
  for (const refused of [
    request("GET", "https://example.com"),
    request("GET", "https://evil.example"),
    request("GET", "http://development.example.com"),
    request("GET", "null"),
    request("POST", undefined, "{}"),
    request("POST", "https://index.example.com", "{}"),
    request("POST", ORIGINS[0], "not json"),
  ]) {
    const response = await answerSession(refused, ORIGINS, run);
    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  }
  expect(run).not.toHaveBeenCalled();
});

test("an empty change body reads as nothing", async () => {
  const change = vi.fn(async (body: unknown) => body ?? "none");
  await answerSession(request("POST", ORIGINS[1], ""), ORIGINS, change);
  expect(change).toHaveBeenCalledWith(undefined);
});
