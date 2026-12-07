import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { setAccountIdentifier } from "@sharadox/account-web-library/identifier-set";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

const identifierOf = (accountId: string) =>
  memory.database
    .selectFrom("account_identifier")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select(["identifier.id", "identifier.value"])
    .where("account_identifier.account_id", "=", accountId)
    .executeTakeFirstOrThrow();

/** A punishment for a rule of the `shop` application (a Ban when `ban`), attached to `attach`. */
const punishment = async (
  ownerId: string,
  key: string,
  {
    ban,
    endsAt,
    identifierId,
    contactId,
  }: { ban: boolean; endsAt: Date | null; identifierId?: string; contactId?: string },
) => {
  let application = await memory.database.selectFrom("application").select("id").executeTakeFirst();
  application ??= await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: ownerId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await createTestRule(memory.database, {
    applicationId: application.id,
    identifier: key,
    type: ban ? "ban" : "warning",
  });
  const { id } = await memory.database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id, created_at: new Date(0), ends_at: endsAt })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (identifierId)
    await memory.database
      .insertInto("punishment_identifier")
      .values({ punishment_id: id, identifier_id: identifierId })
      .execute();
  if (contactId)
    await memory.database
      .insertInto("punishment_contact")
      .values({ punishment_id: id, contact_id: contactId })
      .execute();
  return id;
};

test("changes the Identifier and frees the old one at once", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  const result = await setAccountIdentifier(memory.database, { accountId: ana.accountId, value: "Ana-Pires" });
  expect(result).toEqual({ changed: true, identifierId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  expect((await identifierOf(ana.accountId)).value).toBe("Ana-Pires");
  expect(
    await memory.database.selectFrom("identifier").select("id").where("id", "=", ana.identifierId).execute(),
  ).toEqual([]);
  expect((await setAccountIdentifier(memory.database, { accountId: bea.accountId, value: "ana" })).changed).toBe(true);
});

test("writing it differently keeps the same Identifier", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  expect(await setAccountIdentifier(memory.database, { accountId: ana.accountId, value: "ANA" })).toEqual({
    changed: true,
    identifierId: ana.identifierId,
  });
  expect(await identifierOf(ana.accountId)).toEqual({ id: ana.identifierId, value: "ANA" });
});

test("refuses an invalid Identifier, one taken, or one held by someone else's Punishment", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  await createTestAccount(memory.database, "bea");
  expect(await setAccountIdentifier(memory.database, { accountId: ana.accountId, value: "a--" })).toEqual({
    changed: false,
    reason: "invalid",
  });
  expect(await setAccountIdentifier(memory.database, { accountId: ana.accountId, value: "Bea" })).toEqual({
    changed: false,
    reason: "taken",
  });
  const held = await claimIdentifier(memory.database, { value: "held", contactIds: [] });
  await punishment(ana.accountId, "spam", {
    ban: false,
    endsAt: null,
    identifierId: held.claimed ? held.identifierId : "",
  });
  expect(await setAccountIdentifier(memory.database, { accountId: ana.accountId, value: "held" })).toEqual({
    changed: false,
    reason: "punishment",
  });
});

test("a Ban blocks setting it", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  await punishment(owner.accountId, "spam", { ban: true, endsAt: null, contactId: ana.contactId });
  expect(await setAccountIdentifier(memory.database, { accountId: ana.accountId, value: "other" })).toEqual({
    changed: false,
    reason: "ban",
  });
  expect((await identifierOf(ana.accountId)).value).toBe("ana");
});

test("a Punishment that isn't a Ban moves to the new Identifier; an ended Ban keeps the old one until the cleanup", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const warning = await punishment(owner.accountId, "rudeness", {
    ban: false,
    endsAt: null,
    identifierId: ana.identifierId,
  });
  const result = await setAccountIdentifier(memory.database, { accountId: ana.accountId, value: "second", now: 0 });
  if (!result.changed) throw new Error(result.reason);
  expect(
    await memory.database.selectFrom("punishment_identifier").select(["punishment_id", "identifier_id"]).execute(),
  ).toEqual([{ punishment_id: warning, identifier_id: result.identifierId }]);
  expect(await memory.database.selectFrom("identifier").select("value").orderBy("value").execute()).toEqual([
    { value: "owner" },
    { value: "second" },
  ]);
  await punishment(owner.accountId, "old-ban", {
    ban: true,
    endsAt: new Date(1_000),
    identifierId: result.identifierId,
  });
  const again = await setAccountIdentifier(memory.database, { accountId: ana.accountId, value: "third", now: 5_000 });
  if (!again.changed) throw new Error(again.reason);
  expect(await memory.database.selectFrom("identifier").select("value").orderBy("value").execute()).toEqual([
    { value: "owner" },
    { value: "second" },
    { value: "third" },
  ]);
});
