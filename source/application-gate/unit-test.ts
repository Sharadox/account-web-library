// @vitest-environment node
import { expect, test, vi } from "vitest";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import type { ApplicationGateOptions } from "@sharadox/account-web-library/application-gate/type";
import {
  APPLICATION_PUBLIC_PATHS,
  answerApplicationGate,
  isApplicationPublicPath,
} from "@sharadox/account-web-library/application-gate";

const ACCESS = { id: "access", accountId: "account" } as Access;
const gate = (overrides: Partial<ApplicationGateOptions> = {}): ApplicationGateOptions => ({
  readAccess: vi.fn(async () => null),
  readEntry: vi.fn(async () => ({ allowed: true as const })),
  signInAddress: (locale, back) =>
    `https://account.example.com/${locale}/authentication?return=${encodeURIComponent(back)}`,
  locales: { isLocale: (value) => value === "en" || value === "pt", defaultLocale: "pt" },
  applicationPath: (path) => /^\/[^/]+\/(?:home|job)(?:\/.*)?$/.test(path),
  applicationHome: "/home",
  publicPaths: ["/icon-192.png", "/source/"],
  ownCheckPaths: ["/api/maintenance", "/api/test/"],
  ...overrides,
});
const ask = (options: ApplicationGateOptions, path: string, headers: Record<string, string> = {}) =>
  answerApplicationGate(new Request(`https://application.example.com${path}`, { headers }), options);
const signedIn = (entry: Awaited<ReturnType<ApplicationGateOptions["readEntry"]>> = { allowed: true }) =>
  gate({ readAccess: vi.fn(async () => ACCESS), readEntry: vi.fn(async () => entry) });

test("only security.txt, robots.txt, the icons, Next.js's files and the site's own public paths are anyone's", async () => {
  expect(APPLICATION_PUBLIC_PATHS).toEqual([
    "/.well-known/security.txt",
    "/robots.txt",
    "/favicon.ico",
    "/icon.svg",
    "/apple-icon.png",
    "/_next/",
  ]);
  const options = gate();
  for (const path of [
    "/.well-known/security.txt",
    "/robots.txt",
    "/favicon.ico",
    "/_next/static/a.js",
    "/icon-192.png",
    "/source/x.png",
  ]) {
    expect(isApplicationPublicPath(path, options.publicPaths), path).toBe(true);
    expect(await ask(options, path), path).toEqual({ rewrite: null });
  }
  for (const path of ["/", "/en", "/llms.txt", "/openapi.json", "/sitemap.xml", "/icon-512.png", "/source"])
    expect(isApplicationPublicPath(path, options.publicPaths), path).toBe(false);
  expect(isApplicationPublicPath("/favicon.ico")).toBe(true);
  expect(options.readAccess).not.toHaveBeenCalled();
});

test("routes checking their own secret go on, whoever asks; a folder needs its slash", async () => {
  const options = gate();
  expect(await ask(options, "/api/maintenance")).toEqual({ rewrite: null });
  expect(await ask(options, "/api/test/reset")).toEqual({ rewrite: null });
  expect(options.readAccess).not.toHaveBeenCalled();
  expect(await ask(options, "/api/maintenance-other")).toBeInstanceOf(Response);
  expect(await ask(gate({ publicPaths: undefined, ownCheckPaths: undefined }), "/api/maintenance")).toBeInstanceOf(
    Response,
  );
});

test("signed out, a page or a file goes to the sign-in (307), coming back to it with its query, in its language", async () => {
  const options = gate();
  const page = (await ask(options, "/en/job/1?x=1")) as Response;
  expect(page.status).toBe(307);
  expect(page.headers.get("location")).toBe(
    `https://account.example.com/en/authentication?return=${encodeURIComponent("/en/job/1?x=1")}`,
  );
  // Without a language (the home before its redirect, a file), in the default one.
  expect(((await ask(options, "/llms.txt")) as Response).headers.get("location")).toBe(
    `https://account.example.com/pt/authentication?return=${encodeURIComponent("/llms.txt")}`,
  );
  expect(((await ask(options, "/")) as Response).headers.get("location")).toContain("/pt/authentication?return=%2F");
  expect(options.readAccess).toHaveBeenCalledWith(expect.any(Request));
});

test("signed out, the router's own reads get an empty answer, and an API 401 in JSON, never a redirect", async () => {
  const options = gate();
  const read = (await ask(options, "/en/job", { "sec-fetch-dest": "empty" })) as Response;
  expect(read.status).toBe(204);
  expect(read.headers.get("cache-control")).toBe("no-store");
  expect(((await ask(options, "/en/job", { "sec-fetch-dest": "document" })) as Response).status).toBe(307);
  for (const path of ["/api/job/list", "/api"]) {
    const api = (await ask(options, path)) as Response;
    expect(api.status, path).toBe(401);
    expect(api.headers.get("cache-control")).toBe("no-store");
    expect(await api.json()).toEqual({ refused: "access" });
  }
});

test("let in, everything opens as it is; the entry is asked of the request's Access", async () => {
  const options = signedIn();
  for (const path of ["/en", "/en/privacy", "/en/job/1", "/llms.txt", "/api/job/list"])
    expect(await ask(options, path), path).toEqual({ rewrite: null });
  expect(options.readEntry).toHaveBeenCalledWith(ACCESS);
});

test("not let in yet: the application's pages draw the Not Open Yet page, others are drawn as its home, files and the API refused", async () => {
  const options = signedIn({ allowed: false, reason: "closed" });
  expect(await ask(options, "/en/job/1")).toEqual({ rewrite: null });
  expect(await ask(options, "/en/privacy")).toEqual({ rewrite: "/en/home" });
  expect(await ask(options, "/pt")).toEqual({ rewrite: "/pt/home" });
  for (const path of ["/llms.txt", "/en/opengraph-image", "/en/twitter-image-1a2b", "/api/job/list", "/sitemap.xml"]) {
    const answer = (await ask(options, path)) as Response;
    expect(answer.status, path).toBe(403);
    expect(await answer.json(), path).toEqual({ refused: "closed" });
  }
});

test("refused for another reason (a Ban): the pages close the same way, files are refused, the API answers itself", async () => {
  const options = signedIn({ allowed: false, reason: "prohibition" });
  expect(await ask(options, "/en/home")).toEqual({ rewrite: null });
  expect(await ask(options, "/en/security")).toEqual({ rewrite: "/en/home" });
  const file = (await ask(options, "/openapi.json")) as Response;
  expect(file.status).toBe(403);
  expect(await file.json()).toEqual({ refused: "prohibition" });
  // A Ban keeps the API's reads (its exceptions): the routes answer each way.
  expect(await ask(options, "/api/job/list")).toEqual({ rewrite: null });
});
