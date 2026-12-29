import { afterEach, beforeEach, expect, test } from "vitest";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { addApplicationAddress } from "@sharadox/account-web-library/application-address";
import { createApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { issueAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import { may } from "@sharadox/account-web-library/authorization-check";
import {
  RELYING_PARTY_TICKET_COOKIE,
  RELYING_PARTY_TICKET_LIFETIME_SECONDS,
  completeSignIn,
  listSignedInAccesses,
  readSignedInAccess,
  requestCookies,
  signOut,
  startSignIn,
} from "@sharadox/account-web-library/relying-party";
import type { CookieReader, SignInCompletion, SignedInRead } from "@sharadox/account-web-library/relying-party/type";
import { setUpSubApplication } from "@sharadox/account-web-library/sub-application-set-up";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

const APPLICATION = "micael-pires-application";
const AUTHORIZATION = "https://development.account.sharadox.com";
const RETURN = "https://development.application.micaelpires.com/api/sign-in/complete";
const HOME = "https://development.application.micaelpires.com/en";
const ORIGINS = ["https://development.application.micaelpires.com", "https://development.micaelpires.com"];
const SEAL_KEY = "a-relying-party-seal-key-of-at-least-thirty-two-characters";
const DOMAIN = "micaelpires.com";
const free = { requiresAuthentication: false } as const;

let context: TestServer;
let owner: string;
let ana: string;
let applicationId: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  ana = (await createTestAccount(database, "ana")).accountId;
  await setUpAccountApplication(context.server, { ownerAccountId: owner });
  ({ applicationId } = await setUpSubApplication(context.server, {
    identifier: APPLICATION,
    parentIdentifier: "example",
    rolePrefix: "micael-pires",
    actions: [{ identifier: "finance", ways: { read: free } }],
    roles: [{ identifier: "micael-pires-index", actions: { finance: ["read"] } }],
    closed: true,
  }));
  await addApplicationAddress(database, { actorAccountId: owner, applicationId, address: RETURN });
});
afterEach(() => context.close());

/** The browser's cookies after some Set-Cookie headers (a Max-Age of 0 deletes). */
function jar(headers: readonly string[], before: Record<string, string> = {}): Record<string, string> {
  const cookies = { ...before };
  for (const header of headers) {
    const [pair] = header.split("; ");
    const [name, value] = pair!.split("=") as [string, string];
    if (header.includes("Max-Age=0")) delete cookies[name];
    else cookies[name] = decodeURIComponent(value);
  }
  return cookies;
}
const reader = (cookies: Record<string, string>): CookieReader => ({
  get: (name) => (name in cookies ? { value: cookies[name]! } : undefined),
});

const start = async (back = `${HOME}/finance`, now = 0) =>
  startSignIn({
    applicationIdentifier: APPLICATION,
    authorizationAddress: AUTHORIZATION,
    returnAddress: RETURN,
    locale: "pt",
    back,
    sealKey: SEAL_KEY,
    now,
  });

/** The account site's part: the person (`accountId`) signs in and continues, so a code comes back to the callback. */
async function authorize(location: string, accountId: string): Promise<string> {
  const url = new URL(location);
  const issued = await issueAuthorizationCode(context.server.database, {
    accountId,
    applicationIdentifier: url.searchParams.get("client_id")!,
    returnAddress: url.searchParams.get("redirect_uri")!,
    codeChallenge: url.searchParams.get("code_challenge")!,
    codeChallengeMethod: url.searchParams.get("code_challenge_method")!,
    now: 1_000,
  });
  if (!issued.issued) throw new Error(issued.reason);
  const back = new URL(url.searchParams.get("redirect_uri")!);
  back.searchParams.set("code", issued.code);
  back.searchParams.set("state", url.searchParams.get("state")!);
  return back.href;
}

const complete = (
  url: string,
  cookies: Record<string, string>,
  overrides: Partial<Parameters<typeof completeSignIn>[1]> = {},
): Promise<SignInCompletion> =>
  completeSignIn(context.server, {
    url,
    cookies: reader(cookies),
    sealKey: SEAL_KEY,
    applicationIdentifier: APPLICATION,
    returnAddress: RETURN,
    cookieDomain: DOMAIN,
    environment: "preview",
    allowedBackOrigins: ORIGINS,
    home: HOME,
    clientAddress: "203.0.113.7",
    now: 2_000,
    ...overrides,
  });

/** A whole sign-in of an account, from the browser's cookies before it; the cookies after it. */
async function signIn(accountId: string, before: Record<string, string> = {}) {
  const started = await start();
  const cookies = jar([started.ticketCookie], before);
  const completed = await complete(await authorize(started.location, accountId), cookies);
  if (!completed.signedIn) throw new Error(completed.reason);
  return { completed, cookies: jar(completed.setCookies, cookies) };
}

test("start: the account site's authorization page with PKCE S256, the state and a sealed host-only ticket", async () => {
  const { location, ticketCookie } = await start();
  const url = new URL(location);
  expect(`${url.origin}${url.pathname}`).toBe(`${AUTHORIZATION}/pt/authorization`);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    response_type: "code",
    client_id: APPLICATION,
    redirect_uri: RETURN,
    state: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    code_challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    code_challenge_method: "S256",
  });
  expect(RELYING_PARTY_TICKET_COOKIE).toBe("__Host-sign-in-ticket");
  expect(RELYING_PARTY_TICKET_LIFETIME_SECONDS).toBe(600);
  expect(ticketCookie).toMatch(/^__Host-sign-in-ticket=[^;]+; Path=\/; Max-Age=600; Secure; HttpOnly; SameSite=Lax$/);
  // Nothing readable in the ticket (no verifier, no back address), and every start is new.
  expect(ticketCookie).not.toContain("finance");
  const again = await start();
  expect(new URL(again.location).searchParams.get("state")).not.toBe(url.searchParams.get("state"));
  // A trailing slash on the account site's address is no matter.
  const slashed = await startSignIn({
    applicationIdentifier: APPLICATION,
    authorizationAddress: `${AUTHORIZATION}/`,
    returnAddress: RETURN,
    locale: "en",
    back: HOME,
    sealKey: SEAL_KEY,
  });
  expect(slashed.location.startsWith(`${AUTHORIZATION}/en/authorization?`)).toBe(true);
});

test("complete: the code exchanged in-process for a person's Access of the Application, cookies on the domain, back where it started", async () => {
  const { completed, cookies } = await signIn(ana);
  expect(completed.back).toBe(`${HOME}/finance`);
  expect(completed.accountId).toBe(ana);
  expect(completed.setCookies).toHaveLength(3);
  expect(completed.setCookies[0]).toMatch(
    /^__Secure-development-access=[A-Za-z0-9_-]{43}; Domain=micaelpires\.com; Path=\/; Max-Age=34560000; Secure; HttpOnly; SameSite=Lax$/,
  );
  expect(completed.setCookies[1]).toBe(
    `__Secure-development-access-current=${completed.accessId}; Domain=micaelpires.com; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Lax`,
  );
  expect(completed.setCookies[2]).toBe("__Host-sign-in-ticket=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax");
  const token = cookies["__Secure-development-access"]!;
  expect(await readAccess(context.server.database, { token, applicationIdentifier: APPLICATION })).toMatchObject({
    id: completed.accessId,
    accountId: ana,
    applicationId,
    type: "human",
    expiresAt: null,
  });
  // Production writes production's cookies.
  const started = await start();
  const production = await complete(await authorize(started.location, ana), jar([started.ticketCookie]), {
    environment: "production",
  });
  if (!production.signedIn) throw new Error(production.reason);
  expect(production.setCookies[0]!.startsWith("__Secure-access=")).toBe(true);
  expect(production.setCookies[1]!.startsWith("__Secure-access-current=")).toBe(true);
  // A local server (no domain): host-only cookies.
  const local = await start();
  const hostOnly = await complete(await authorize(local.location, ana), jar([local.ticketCookie]), {
    cookieDomain: undefined,
  });
  if (!hostOnly.signedIn) throw new Error(hostOnly.reason);
  expect(hostOnly.setCookies[0]).not.toContain("Domain=");
});

test("a closed Application's Access: its owner gets in, everyone else is told it is closed", async () => {
  const { database } = context.server;
  const signedIn = async (accountId: string) => {
    const { cookies } = await signIn(accountId);
    const access = await readSignedInAccess(context.server, {
      cookies: reader(cookies),
      environment: "preview",
      applicationIdentifier: APPLICATION,
    });
    if (!access) throw new Error("no access");
    return may(database, { access, applicationIdentifier: APPLICATION, actionIdentifier: "finance", way: "read" });
  };
  expect(await signedIn(owner)).toEqual({ allowed: true });
  expect(await signedIn(ana)).toEqual({ allowed: false, reason: "closed" });
});

test("several accounts on one browser: the newest is in use, the oldest past five is signed out for good", async () => {
  let cookies: Record<string, string> = {};
  const accessIds: string[] = [];
  const accounts = [owner, ana];
  for (let index = 0; index < 4; index += 1)
    accounts.push((await createTestAccount(context.server.database, `person-${index}`)).accountId);
  for (const accountId of accounts) {
    const result = await signIn(accountId, cookies);
    accessIds.push(result.completed.accessId);
    cookies = result.cookies;
  }
  const options = { cookies: reader(cookies), environment: "preview" as const, applicationIdentifier: APPLICATION };
  expect((await readSignedInAccess(context.server, options))?.id).toBe(accessIds[5]);
  const listed = await listSignedInAccesses(context.server, options);
  expect(listed.map(({ id }) => id)).toEqual(accessIds.slice(1).reverse());
  // The first one no longer fits: its Access is gone.
  expect(
    await context.server.database.selectFrom("access").select("id").where("id", "=", accessIds[0]!).executeTakeFirst(),
  ).toBeUndefined();
  // Signing in again as an account already on the browser keeps one token for it and makes it current.
  const again = await signIn(ana, cookies);
  const current = await readSignedInAccess(context.server, { ...options, cookies: reader(again.cookies) });
  expect(current?.accountId).toBe(ana);
});

test("read: the chosen account, else the newest; a deleted Access, another environment or Application reads nothing", async () => {
  const first = await signIn(owner);
  const second = await signIn(ana, first.cookies);
  const options = { environment: "preview", applicationIdentifier: APPLICATION } as const;
  const read = (cookies: Record<string, string>, more: Partial<SignedInRead> = {}) =>
    readSignedInAccess(context.server, { ...options, cookies: reader(cookies), ...more });
  expect((await read(second.cookies))?.accountId).toBe(ana);
  const chosen = { ...second.cookies, "__Secure-development-access-current": first.completed.accessId };
  expect((await read(chosen))?.accountId).toBe(owner);
  // An unknown current: the newest.
  expect((await read({ ...second.cookies, "__Secure-development-access-current": "x" }))?.accountId).toBe(ana);
  expect(await read({})).toBeNull();
  expect(await read(second.cookies, { environment: "production" })).toBeNull();
  expect(await read(second.cookies, { applicationIdentifier: "example" })).toBeNull();
  // Deleted on the account site (or the account deleted): the next request reads the other account, then nothing.
  await context.server.database.deleteFrom("access").where("id", "=", second.completed.accessId).execute();
  expect((await read(second.cookies))?.accountId).toBe(owner);
  await context.server.database.deleteFrom("account").where("id", "=", owner).execute();
  expect(await read(second.cookies)).toBeNull();
  expect(await listSignedInAccesses(context.server, { ...options, cookies: reader(second.cookies) })).toEqual([]);
});

test("sign out: the account in use's Access deleted and forgotten, the others kept; all of them, or the last, clears both cookies", async () => {
  const first = await signIn(owner);
  const second = await signIn(ana, first.cookies);
  const options = { environment: "preview" as const, applicationIdentifier: APPLICATION, cookieDomain: DOMAIN };
  const out = await signOut(context.server, { ...options, cookies: reader(second.cookies) });
  expect(out.signedOut).toBe(true);
  const after = jar(out.setCookies, second.cookies);
  expect(out.setCookies).toEqual([
    `__Secure-development-access=${first.cookies["__Secure-development-access"]}; Domain=micaelpires.com; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Lax`,
    "__Secure-development-access-current=; Domain=micaelpires.com; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax",
  ]);
  const read = (cookies: Record<string, string>) =>
    readSignedInAccess(context.server, { ...options, cookies: reader(cookies) });
  expect((await read(after))?.accountId).toBe(owner);
  expect(
    await readAccess(context.server.database, {
      token: second.cookies["__Secure-development-access"]!.split(".")[1]!,
      applicationIdentifier: APPLICATION,
    }),
  ).toBeUndefined();
  // The last one: both cookies cleared.
  const last = await signOut(context.server, { ...options, cookies: reader(after) });
  expect(last.signedOut).toBe(true);
  expect(last.setCookies).toEqual([
    "__Secure-development-access=; Domain=micaelpires.com; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax",
    "__Secure-development-access-current=; Domain=micaelpires.com; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax",
  ]);
  expect(await read(jar(last.setCookies, after))).toBeNull();
  // Nobody signed in: nothing deleted, the cookies cleared all the same.
  const nobody = await signOut(context.server, { ...options, cookies: reader({}) });
  expect(nobody).toEqual({ signedOut: false, setCookies: last.setCookies });
  // Every account at once.
  const third = await signIn(owner);
  const fourth = await signIn(ana, third.cookies);
  const all = await signOut(context.server, { ...options, cookies: reader(fourth.cookies), all: true });
  expect(all).toEqual({ signedOut: true, setCookies: last.setCookies });
  expect(await context.server.database.selectFrom("access").select("id").execute()).toEqual([]);
});

test("the back address: an exact allowed https origin or a path of this site, else the site's home", async () => {
  const back = async (address: string) => {
    const started = await start(address);
    const completed = await complete(await authorize(started.location, ana), jar([started.ticketCookie]));
    if (!completed.signedIn) throw new Error(completed.reason);
    return completed.back;
  };
  expect(await back("https://development.micaelpires.com/en?x=1#top")).toBe(
    "https://development.micaelpires.com/en?x=1#top",
  );
  expect(await back("/en/finance?tab=all")).toBe("https://development.application.micaelpires.com/en/finance?tab=all");
  for (const refused of [
    "https://micaelpires.com/en", // production, from a preview
    "https://evil.com/en",
    "http://development.micaelpires.com/en",
    "https://development.micaelpires.com.evil.com/en",
    "https://user@development.micaelpires.com/en",
    "//evil.com/en",
    "/\\evil.com",
    "javascript:alert(1)",
    "",
  ])
    expect(await back(refused), refused).toBe(HOME);
});

test("every failure is a typed refusal, the ticket cleared, never a throw", async () => {
  const cleared = "__Host-sign-in-ticket=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";
  const refused = (completion: SignInCompletion) => {
    expect(completion.signedIn).toBe(false);
    expect(completion.setCookies).toEqual([cleared]);
    expect(completion.back).toBe(HOME);
    return completion.signedIn ? undefined : completion.reason;
  };
  const started = await start();
  const cookies = jar([started.ticketCookie]);
  const callback = await authorize(started.location, ana);
  const url = new URL(callback);
  const without = (name: string) => {
    const copy = new URL(url);
    copy.searchParams.delete(name);
    return copy.href;
  };
  // No ticket, a broken one, an expired one, another key's.
  expect(refused(await complete(callback, {}))).toBe("ticket");
  expect(refused(await complete(callback, { [RELYING_PARTY_TICKET_COOKIE]: "broken" }))).toBe("ticket");
  expect(refused(await complete(callback, cookies, { now: 600_001 }))).toBe("ticket");
  expect(refused(await complete(callback, cookies, { sealKey: `${SEAL_KEY}-other` }))).toBe("ticket");
  // The ticket was made for another Application or callback.
  expect(refused(await complete(callback, cookies, { applicationIdentifier: "example" }))).toBe("ticket");
  expect(refused(await complete(callback, cookies, { returnAddress: `${RETURN}/other` }))).toBe("ticket");
  // A state that isn't the ticket's (another tab's sign-in, a forged callback), or none.
  const forged = new URL(url);
  forged.searchParams.set("state", "A".repeat(43));
  expect(refused(await complete(forged.href, cookies))).toBe("state");
  expect(refused(await complete(without("state"), cookies))).toBe("state");
  // The person said no on the account site.
  const denied = new URL(RETURN);
  denied.searchParams.set("error", "access_denied");
  denied.searchParams.set("state", url.searchParams.get("state")!);
  expect(refused(await complete(denied.href, cookies))).toBe("denied");
  expect(refused(await complete(without("code"), cookies))).toBe("code");
  // A wrong secret for a confidential Application, then the code itself.
  await createApplicationSecret(context.server.database, { actorAccountId: owner, applicationId });
  expect(refused(await complete(callback, cookies, { applicationSecret: "wrong" }))).toBe("secret");
  expect(refused(await complete(callback, cookies, { applicationSecret: undefined }))).toBe("secret");
  // An address that isn't one.
  expect(refused(await complete("not an address", cookies))).toBe("state");
});

test("a code that isn't valid, the rate limit, and a database that fails are refusals too", async () => {
  const started = await start();
  const cookies = jar([started.ticketCookie]);
  const callback = await authorize(started.location, ana);
  const state = new URL(callback).searchParams.get("state")!;
  expect(await complete(`${RETURN}?code=${"C".repeat(43)}&state=${state}`, cookies)).toMatchObject({
    signedIn: false,
    reason: "code",
  });
  const limited = {
    ...context.server,
    limits: { applicationRequestsPerAddress: { capacity: 1, refillPerSecond: 1e-6 } },
  };
  const input = (address: string) => ({
    url: callback,
    cookies: reader(cookies),
    sealKey: SEAL_KEY,
    applicationIdentifier: APPLICATION,
    returnAddress: RETURN,
    cookieDomain: DOMAIN,
    environment: "preview" as const,
    allowedBackOrigins: ORIGINS,
    home: HOME,
    clientAddress: address,
    now: 2_000,
  });
  await completeSignIn(limited, input("198.51.100.9"));
  expect(await completeSignIn(limited, input("198.51.100.9"))).toMatchObject({
    signedIn: false,
    reason: "rate-limit",
    retryAfterSeconds: expect.any(Number),
  });
  const unreachable = new Proxy(context.server.database, {
    get: () => {
      throw new Error("the database is unreachable");
    },
  });
  expect(await completeSignIn({ ...context.server, database: unreachable }, input("203.0.113.8"))).toMatchObject({
    signedIn: false,
    reason: "unavailable",
  });
});

test("start refuses a seal key shorter than 32 characters", () => {
  expect(() =>
    startSignIn({
      applicationIdentifier: APPLICATION,
      authorizationAddress: AUTHORIZATION,
      returnAddress: RETURN,
      locale: "en",
      back: HOME,
      sealKey: "short",
    }),
  ).toThrow("sealKey");
});

test("a Request's cookies as a reader, so readSignedInAccess serves a gate's readAccess(request)", async () => {
  const { cookies } = await signIn(ana);
  const header = Object.entries(cookies)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("; ");
  const request = new Request("https://development.application.micaelpires.com/en", {
    headers: { cookie: `other=1; broken; ${header}` },
  });
  const access = await readSignedInAccess(context.server, {
    cookies: requestCookies(request),
    environment: "preview",
    applicationIdentifier: APPLICATION,
  });
  expect(access?.accountId).toBe(ana);
  expect(requestCookies(request).get("other")).toEqual({ value: "1" });
  expect(requestCookies(request).get("missing")).toBeUndefined();
  expect(requestCookies(new Request("https://example.com")).get("other")).toBeUndefined();
  expect(
    requestCookies(new Request("https://example.com", { headers: { cookie: "bad=%E0%A4%A" } })).get("bad"),
  ).toEqual({
    value: "%E0%A4%A",
  });
});
