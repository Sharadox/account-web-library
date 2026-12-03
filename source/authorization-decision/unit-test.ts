import { expect, test } from "vitest";
import { authorizationAnswer, decideAuthorization } from "@sharadox/account-web-library/authorization-decision";
import type { AuthorizationRequest } from "@sharadox/account-web-library/authorization-request/type";
import type { SignedInAccount } from "@sharadox/account-web-library/browser-session-read/type";

const now = Date.parse("2026-12-03T12:00:00Z");
const account = (accountId: string, minutesAgo = 5): SignedInAccount => ({
  accountId,
  accountSessionId: `session-${accountId}`,
  identifier: accountId,
  name: accountId,
  pictureId: null,
  signedInAt: new Date(now - minutesAgo * 60_000),
  secondFactorAt: null,
});
const request = (change: Partial<AuthorizationRequest> = {}): AuthorizationRequest => ({
  client: { id: "c", key: "platform", name: "Platform", trusted: true },
  redirectAddress: "https://platform.example.com/callback",
  scope: ["openid"],
  state: "s",
  nonce: null,
  codeChallenge: "c",
  prompt: [],
  maximumAgeSeconds: null,
  ...change,
});
const foreign = { client: { id: "c", key: "robot", name: "Robot", trusted: false } };
const ana = account("ana");
const rui = account("rui");
const decide = (
  change: Partial<AuthorizationRequest> = {},
  accounts = [ana],
  more: { currentId?: string; chosenId?: string; startedAt?: number; approved?: boolean } = {},
) => decideAuthorization(request(change), { accounts, now, ...more });

test("someone signed in goes straight through to our own application", () => {
  expect(decide()).toEqual({ step: "grant", account: ana });
});

test("the account in use goes through, else the last to sign in", () => {
  expect(decide({}, [ana, rui], { currentId: "ana" })).toEqual({ step: "grant", account: ana });
  expect(decide({}, [ana, rui])).toEqual({ step: "grant", account: rui });
  expect(decide({}, [ana, rui], { currentId: "gone" })).toEqual({ step: "grant", account: rui });
});

test("nobody signed in signs in first", () => {
  expect(decide({}, [])).toEqual({ step: "sign-in" });
});

test("a client may ask for a choice of account, made once", () => {
  expect(decide({ prompt: ["select_account"] }, [ana, rui])).toEqual({ step: "select-account" });
  expect(decide({ prompt: ["select_account"] }, [ana, rui], { chosenId: "ana" })).toEqual({
    step: "grant",
    account: ana,
  });
  expect(decide({ prompt: ["select_account"] }, [ana], { chosenId: "gone" })).toEqual({ step: "select-account" });
});

test("a client may ask for a new sign-in, made after its request", () => {
  expect(decide({ prompt: ["login"] })).toEqual({ step: "sign-in" });
  expect(decide({ prompt: ["login"] }, [ana], { startedAt: now - 60_000 })).toEqual({ step: "sign-in" });
  expect(decide({ prompt: ["login"] }, [ana], { startedAt: now - 10 * 60_000 })).toEqual({
    step: "grant",
    account: ana,
  });
});

test("a client may ask for a recent sign-in", () => {
  expect(decide({ maximumAgeSeconds: 600 })).toEqual({ step: "grant", account: ana });
  expect(decide({ maximumAgeSeconds: 299 })).toEqual({ step: "sign-in" });
  expect(decide({ maximumAgeSeconds: 0 }, [ana], { startedAt: now - 10 * 60_000 })).toEqual({
    step: "grant",
    account: ana,
  });
});

test("anyone else's program always asks for permission, and so may ours", () => {
  expect(decide(foreign)).toEqual({ step: "consent", account: ana });
  expect(decide(foreign, [ana], { approved: true })).toEqual({ step: "grant", account: ana });
  expect(decide({ prompt: ["consent"] })).toEqual({ step: "consent", account: ana });
  expect(decide({ prompt: ["consent"] }, [ana], { approved: true })).toEqual({ step: "grant", account: ana });
});

test("asked to show nothing, it only says what would be needed", () => {
  const prompt: AuthorizationRequest["prompt"] = ["none"];
  expect(decide({ prompt })).toEqual({ step: "grant", account: ana });
  expect(decide({ prompt }, [])).toEqual({ step: "refuse", error: "login_required" });
  expect(decide({ prompt, maximumAgeSeconds: 1 })).toEqual({ step: "refuse", error: "login_required" });
  expect(decide({ prompt, ...foreign })).toEqual({ step: "refuse", error: "consent_required" });
  expect(decide({ prompt, ...foreign }, [ana], { approved: true })).toEqual({
    step: "refuse",
    error: "consent_required",
  });
});

test("the answer goes to the client's address, naming who answers, keeping its own fields", () => {
  const issuer = "https://account.example.com";
  expect(authorizationAnswer({ address: "https://a.example.com/b", state: "x y", issuer, code: "c" })).toBe(
    "https://a.example.com/b?code=c&state=x+y&iss=https%3A%2F%2Faccount.example.com",
  );
  expect(
    authorizationAnswer({ address: "https://a.example.com/b?k=v", state: null, issuer, error: "access_denied" }),
  ).toBe("https://a.example.com/b?k=v&error=access_denied&iss=https%3A%2F%2Faccount.example.com");
});
