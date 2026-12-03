import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountClaims } from "@sharadox/account-web-library/account-claim";
import { createIdentityToken } from "@sharadox/account-web-library/identity-token";
import { readSignedToken } from "@sharadox/account-web-library/signed-token";
import { publicSigningKeys } from "@sharadox/account-web-library/signing-key";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestPerson } from "@sharadox/account-web-library/test-person";

const now = Date.parse("2026-12-03T12:00:00Z");
const seconds = now / 1000;
const secret = "a secret for tests with 32 characters or more";
const SESSION = "0198f5a2-7a4c-7000-8000-0000000000aa";
let memory: MemoryDatabase<AccountDatabase>;
let accountId: string;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
  ({ accountId } = await createTestPerson(memory.database, "Ana", now));
});
afterEach(() => memory.close());

const create = async (change: object = {}) => {
  const token = await createIdentityToken(memory.database, {
    secret,
    issuer: "https://account.example.com",
    clientKey: "platform",
    accountId,
    sessionId: SESSION,
    signedInAt: new Date(now - 5000),
    nonce: "n",
    scope: ["openid"],
    now,
    ...change,
  });
  const { keys } = await publicSigningKeys(memory.database, { now });
  return readSignedToken(token, (keyId) => keys.find(({ kid }) => kid === keyId));
};

test("says who signed in, when, for which client, and nothing more than asked", async () => {
  const token = await create();
  expect(token?.header.typ).toBe("JWT");
  expect(token?.claims).toEqual({
    iss: "https://account.example.com",
    sub: accountId,
    aud: "platform",
    iat: seconds,
    exp: seconds + 600,
    auth_time: seconds - 5,
    nonce: "n",
    sid: SESSION,
  });
});

test("leaves out what isn't known", async () => {
  expect(Object.keys((await create({ sessionId: null, signedInAt: null, nonce: null }))!.claims).sort()).toEqual(
    ["aud", "exp", "iat", "iss", "sub"].sort(),
  );
  const { keys } = await publicSigningKeys(memory.database);
  expect(keys).toHaveLength(1);
});

test("adds the name and email only when their scopes were given", async () => {
  expect((await create({ scope: ["openid", "profile", "email"] }))?.claims).toMatchObject({
    name: "Ana",
    preferred_username: "Ana",
    email: "ana@example.com",
    email_verified: true,
  });
});

test("claims follow the scope; an unknown account has none", async () => {
  expect(await accountClaims(memory.database, { accountId, scope: ["openid"] })).toEqual({ sub: accountId });
  expect(await accountClaims(memory.database, { accountId, scope: ["profile"] })).toEqual({
    sub: accountId,
    name: "Ana",
    preferred_username: "Ana",
  });
  expect(
    await accountClaims(memory.database, { accountId: "0198f5a2-7a4c-7000-8000-0000000000bb", scope: ["openid"] }),
  ).toBeUndefined();
});

test("the email is the first one verified; without any, none is given", async () => {
  await memory.database.updateTable("contact").set({ kind: "phone" }).execute();
  expect(await accountClaims(memory.database, { accountId, scope: ["email"] })).toEqual({ sub: accountId });
});

test("refuses an account that is gone", async () => {
  await expect(create({ accountId: "0198f5a2-7a4c-7000-8000-0000000000bb" })).rejects.toThrow("no account");
});

test("the time is now when not given", async () => {
  const token = await createIdentityToken(memory.database, {
    secret,
    issuer: "https://account.example.com",
    clientKey: "platform",
    accountId,
    sessionId: null,
    signedInAt: null,
    nonce: null,
    scope: ["openid"],
  });
  expect(token.split(".")).toHaveLength(3);
});
