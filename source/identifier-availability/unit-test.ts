import { encryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { identifierAvailability } from "@sharadox/account-web-library/identifier-availability";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

/** An identifier without an account, under an active Punishment attached to it and to `contactId` when given. */
const orphanUnderPunishment = async (ownerId: string, value: string, contactId?: string) => {
  const identifier = await memory.database
    .insertInto("identifier")
    .values(await encryptIdentifierValue(keyring, value))
    .returning("id")
    .executeTakeFirstOrThrow();
  const application = await memory.database
    .insertInto("application")
    .values({ identifier: `shop-${value}`, owner_account_id: ownerId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await createTestRule(memory.database, {
    applicationId: application.id,
    identifier: "spam",
    punishment: "warning",
  });
  await issueTestPunishment(memory.database, {
    rule,
    identifierIds: [identifier.id],
    contactIds: contactId ? [contactId] : [],
    createdAt: new Date(0),
    endsAt: new Date(10_000),
  });
};

test("free, invalid, taken by another account, or the account's own", async () => {
  const ana = await createTestAccount(memory.database, "Ana");
  expect(await identifierAvailability(memory.database, { keyring, value: "bea" })).toEqual({ available: true });
  expect(await identifierAvailability(memory.database, { keyring, value: "a--b" })).toEqual({
    available: false,
    reason: "invalid",
  });
  expect(await identifierAvailability(memory.database, { keyring, value: "ANA" })).toEqual({
    available: false,
    reason: "taken",
  });
  expect(await identifierAvailability(memory.database, { keyring, value: "ANA", accountId: ana.accountId })).toEqual({
    available: true,
  });
});

test("an Identifier without an account is free, unless an active Punishment of someone else holds it", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  await memory.database
    .insertInto("identifier")
    .values(await encryptIdentifierValue(keyring, "left"))
    .execute();
  expect(await identifierAvailability(memory.database, { keyring, value: "Left" })).toEqual({ available: true });
  await orphanUnderPunishment(owner.accountId, "held");
  expect(await identifierAvailability(memory.database, { keyring, value: "held", now: 5_000 })).toEqual({
    available: false,
    reason: "punishment",
  });
  // Once the Punishment ended, it is free again.
  expect(await identifierAvailability(memory.database, { keyring, value: "held", now: 20_000 })).toEqual({
    available: true,
  });
  // The person the Punishment is also attached to (by a Contact) may take it back.
  await orphanUnderPunishment(owner.accountId, "mine", ana.contactId);
  expect(
    await identifierAvailability(memory.database, { keyring, value: "mine", contactIds: [ana.contactId], now: 5_000 }),
  ).toEqual({
    available: true,
  });
  expect(
    await identifierAvailability(memory.database, { keyring, value: "mine", accountId: ana.accountId, now: 5_000 }),
  ).toEqual({
    available: true,
  });
});
