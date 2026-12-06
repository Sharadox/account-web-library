import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import {
  AUTHENTICATION_CODE_ATTEMPTS,
  AUTHENTICATION_CODE_LIFETIME_SECONDS,
  AUTHENTICATION_CODE_RESEND_SECONDS,
  createAuthenticationCode,
  verifyAuthenticationCode,
} from "@sharadox/account-web-library/authentication-code";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

const secret = "a-root-secret-of-at-least-thirty-two-characters";
let memory: MemoryDatabase<AccountServerDatabase>;
let contactId: string;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
  ({ contactId } = await findOrCreateEmailContact(memory.database, "ana@example.com"));
});
afterEach(() => memory.close());

test("codes last 10 minutes, can be sent again after a minute, and allow 5 attempts", () => {
  expect([
    AUTHENTICATION_CODE_LIFETIME_SECONDS,
    AUTHENTICATION_CODE_RESEND_SECONDS,
    AUTHENTICATION_CODE_ATTEMPTS,
  ]).toEqual([600, 60, 5]);
});

test("a new code replaces the previous one; it works once and is deleted then", async () => {
  const first = await createAuthenticationCode(memory.database, { contactId, secret, now: 0 });
  expect(first).toEqual({ code: expect.stringMatching(/^\d{6}$/), expiresAt: new Date(600_000) });
  const row = await memory.database.selectFrom("authentication_code").select("code_hash").executeTakeFirstOrThrow();
  expect(row.code_hash).not.toContain(first.code);
  const second = await createAuthenticationCode(memory.database, { contactId, secret, now: 1_000 });
  expect(await memory.database.selectFrom("authentication_code").select("id").execute()).toHaveLength(1);
  expect(
    await verifyAuthenticationCode(memory.database, {
      contactId,
      code: ` ${second.code.slice(0, 3)} ${second.code.slice(3)} `,
      secret,
      now: 2_000,
    }),
  ).toEqual({
    valid: true,
  });
  expect(await verifyAuthenticationCode(memory.database, { contactId, code: second.code, secret, now: 2_000 })).toEqual(
    {
      valid: false,
      reason: "none",
    },
  );
});

test("wrong codes count; the fifth deletes the code; an expired code is deleted", async () => {
  const { code } = await createAuthenticationCode(memory.database, { contactId, secret, now: 0 });
  const wrong = code === "000000" ? "111111" : "000000";
  for (let attempt = 1; attempt < 5; attempt += 1)
    expect(await verifyAuthenticationCode(memory.database, { contactId, code: wrong, secret, now: 0 })).toEqual({
      valid: false,
      reason: "incorrect",
    });
  expect(await verifyAuthenticationCode(memory.database, { contactId, code: wrong, secret, now: 0 })).toEqual({
    valid: false,
    reason: "incorrect",
  });
  expect(await verifyAuthenticationCode(memory.database, { contactId, code, secret, now: 0 })).toEqual({
    valid: false,
    reason: "none",
  });
  const late = await createAuthenticationCode(memory.database, { contactId, secret });
  expect(
    await verifyAuthenticationCode(memory.database, {
      contactId,
      code: late.code,
      secret,
      now: late.expiresAt.getTime(),
    }),
  ).toEqual({ valid: false, reason: "none" });
  expect(await memory.database.selectFrom("authentication_code").select("id").execute()).toEqual([]);
  const fresh = await createAuthenticationCode(memory.database, { contactId, secret });
  expect(await verifyAuthenticationCode(memory.database, { contactId, code: fresh.code, secret })).toEqual({
    valid: true,
  });
});
