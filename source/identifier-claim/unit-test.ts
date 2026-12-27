import {
  encryptIdentifierValue,
  decryptIdentifierValue,
  identifierValueIndex,
} from "@sharadox/account-web-library/identifier-value-field";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("creates a new Identifier, or takes one without an account (written as asked)", async () => {
  await memory.database
    .insertInto("identifier")
    .values(await encryptIdentifierValue(keyring, "left"))
    .execute();
  const made = await claimIdentifier(memory.database, { keyring, value: "New", contactIds: [] });
  expect(made).toEqual({ claimed: true, identifierId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  const taken = await claimIdentifier(memory.database, { keyring, value: "LEFT", contactIds: [] });
  const left = await memory.database
    .selectFrom("identifier")
    .select(["id", "value_ciphertext"])
    .where("value_index", "=", await identifierValueIndex(keyring, "left"))
    .executeTakeFirstOrThrow();
  expect(taken).toEqual({ claimed: true, identifierId: left.id });
  // Written as asked.
  expect(await decryptIdentifierValue(keyring, left.value_ciphertext)).toBe("LEFT");
});

test("refuses an invalid Identifier, one linked to an account, or one held by someone else's Punishment", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  expect(await claimIdentifier(memory.database, { keyring, value: "-x", contactIds: [] })).toEqual({
    claimed: false,
    reason: "invalid",
  });
  expect(await claimIdentifier(memory.database, { keyring, value: "Owner", contactIds: [] })).toEqual({
    claimed: false,
    reason: "taken",
  });
  const identifier = await memory.database
    .insertInto("identifier")
    .values(await encryptIdentifierValue(keyring, "held"))
    .returning("id")
    .executeTakeFirstOrThrow();
  const application = await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await createTestRule(memory.database, {
    applicationId: application.id,
    identifier: "spam",
    punishment: "warning",
  });
  await issueTestPunishment(memory.database, { rule, identifierIds: [identifier.id] });
  expect(await claimIdentifier(memory.database, { keyring, value: "held", contactIds: [] })).toEqual({
    claimed: false,
    reason: "punishment",
  });
});
