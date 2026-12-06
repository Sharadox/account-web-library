import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { identifierAvailability } from "@sharadox/account-web-library/identifier-availability";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

/** An identifier without an account, under an active Penalty attached to it and to `contactId` when given. */
const orphanUnderPenalty = async (ownerId: string, value: string, contactId?: string) => {
  const identifier = await memory.database
    .insertInto("identifier")
    .values({ value })
    .returning("id")
    .executeTakeFirstOrThrow();
  const application = await memory.database
    .insertInto("application")
    .values({ key: `shop-${value}`, owner_account_id: ownerId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await memory.database
    .insertInto("rule")
    .values({ application_id: application.id, key: "spam" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const penalty = await memory.database
    .insertInto("penalty")
    .values({ rule_id: rule.id, created_at: new Date(0), ends_at: new Date(10_000) })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("penalty_identifier")
    .values({ penalty_id: penalty.id, identifier_id: identifier.id })
    .execute();
  if (contactId)
    await memory.database
      .insertInto("penalty_contact")
      .values({ penalty_id: penalty.id, contact_id: contactId })
      .execute();
};

test("free, invalid, taken by another account, or the account's own", async () => {
  const ana = await createTestAccount(memory.database, "Ana");
  expect(await identifierAvailability(memory.database, { value: "bea" })).toEqual({ available: true });
  expect(await identifierAvailability(memory.database, { value: "a--b" })).toEqual({
    available: false,
    reason: "invalid",
  });
  expect(await identifierAvailability(memory.database, { value: "ANA" })).toEqual({
    available: false,
    reason: "taken",
  });
  expect(await identifierAvailability(memory.database, { value: "ANA", accountId: ana.accountId })).toEqual({
    available: true,
  });
});

test("an Identifier without an account is free, unless an active Penalty of someone else holds it", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  await memory.database.insertInto("identifier").values({ value: "left" }).execute();
  expect(await identifierAvailability(memory.database, { value: "Left" })).toEqual({ available: true });
  await orphanUnderPenalty(owner.accountId, "held");
  expect(await identifierAvailability(memory.database, { value: "held", now: 5_000 })).toEqual({
    available: false,
    reason: "penalty",
  });
  // Once the Penalty ended, it is free again.
  expect(await identifierAvailability(memory.database, { value: "held", now: 20_000 })).toEqual({ available: true });
  // The person the Penalty is also attached to (by a Contact) may take it back.
  await orphanUnderPenalty(owner.accountId, "mine", ana.contactId);
  expect(
    await identifierAvailability(memory.database, { value: "mine", contactIds: [ana.contactId], now: 5_000 }),
  ).toEqual({
    available: true,
  });
  expect(
    await identifierAvailability(memory.database, { value: "mine", accountId: ana.accountId, now: 5_000 }),
  ).toEqual({
    available: true,
  });
});
