import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("creates a new Identifier, or takes one without an account (written as asked)", async () => {
  await memory.database.insertInto("identifier").values({ value: "left" }).execute();
  const made = await claimIdentifier(memory.database, { value: "New", contactIds: [] });
  expect(made).toEqual({ claimed: true, identifierId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  const taken = await claimIdentifier(memory.database, { value: "LEFT", contactIds: [] });
  const left = await memory.database
    .selectFrom("identifier")
    .select(["id", "value"])
    .where("value", "=", "LEFT")
    .executeTakeFirstOrThrow();
  expect(taken).toEqual({ claimed: true, identifierId: left.id });
});

test("refuses an invalid Identifier, one linked to an account, or one held by someone else's Punishment", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  expect(await claimIdentifier(memory.database, { value: "-x", contactIds: [] })).toEqual({
    claimed: false,
    reason: "invalid",
  });
  expect(await claimIdentifier(memory.database, { value: "Owner", contactIds: [] })).toEqual({
    claimed: false,
    reason: "taken",
  });
  const identifier = await memory.database
    .insertInto("identifier")
    .values({ value: "held" })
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
    type: "warning",
  });
  const punishment = await memory.database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("punishment_identifier")
    .values({ punishment_id: punishment.id, identifier_id: identifier.id })
    .execute();
  expect(await claimIdentifier(memory.database, { value: "held", contactIds: [] })).toEqual({
    claimed: false,
    reason: "punishment",
  });
});
