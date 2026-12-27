import { afterEach, beforeEach, expect, test } from "vitest";
import { createHash } from "node:crypto";
import {
  PASSKEY_CHALLENGE_LIFETIME,
  createPasskeyChallenge,
  spendPasskeyChallenge,
} from "@sharadox/account-web-library/passkey-challenge";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("a challenge is 32 random bytes in base64url, stored only by its hash, for 5 minutes", async () => {
  const { database } = test_.server;
  const { challenge } = await createPasskeyChallenge(database, { now: 1_000 });
  expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(PASSKEY_CHALLENGE_LIFETIME).toBe(300_000);
  expect(await database.selectFrom("passkey_challenge").select(["challenge_hash", "expires_at"]).execute()).toEqual([
    { challenge_hash: createHash("sha256").update(challenge).digest("hex"), expires_at: new Date(301_000) },
  ]);
});

test("an authentication's challenge is spent once, before it expires, and never as a registration's", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "ana");
  const first = await createPasskeyChallenge(database, { now: 0 });
  expect(await spendPasskeyChallenge(database, { challenge: first.challenge, accountId: ana.accountId, now: 0 })).toBe(
    false,
  );
  const second = await createPasskeyChallenge(database, { now: 0 });
  expect(await spendPasskeyChallenge(database, { challenge: second.challenge, now: 1 })).toBe(true);
  expect(await spendPasskeyChallenge(database, { challenge: second.challenge, now: 1 })).toBe(false);
  const late = await createPasskeyChallenge(database, { now: 0 });
  expect(await spendPasskeyChallenge(database, { challenge: late.challenge, now: PASSKEY_CHALLENGE_LIFETIME })).toBe(
    false,
  );
  expect(await spendPasskeyChallenge(database, { challenge: "unknown", now: 0 })).toBe(false);
});

test("a registration's challenge is spent only for its own account", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "ana");
  const bea = await createTestAccount(database, "bea");
  const { challenge } = await createPasskeyChallenge(database, { accountId: ana.accountId, now: 0 });
  expect(await database.selectFrom("passkey_challenge_account").select("account_id").execute()).toEqual([
    { account_id: ana.accountId },
  ]);
  expect(await spendPasskeyChallenge(database, { challenge, accountId: bea.accountId, now: 0 })).toBe(false);
  const again = await createPasskeyChallenge(database, { accountId: ana.accountId, now: 0 });
  expect(await spendPasskeyChallenge(database, { challenge: again.challenge, now: 0 })).toBe(false);
  const third = await createPasskeyChallenge(database, { accountId: ana.accountId, now: 0 });
  expect(await spendPasskeyChallenge(database, { challenge: third.challenge, accountId: ana.accountId, now: 0 })).toBe(
    true,
  );
  expect(challenge).not.toBe(third.challenge);
});

test("making a challenge deletes the expired ones", async () => {
  const { database } = test_.server;
  await createPasskeyChallenge(database, { now: 0 });
  await createPasskeyChallenge(database, { now: PASSKEY_CHALLENGE_LIFETIME });
  expect(await database.selectFrom("passkey_challenge").select("id").execute()).toHaveLength(1);
});
