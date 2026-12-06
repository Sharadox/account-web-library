import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { changeIdentifier } from "@sharadox/account-web-library/identifier-change";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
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

/** A penalty for a rule of the `shop` application (a Ban when `ban`), attached to `attach`. */
const penalty = async (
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
    .values({ key: "shop", owner_account_id: ownerId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await memory.database
    .insertInto("rule")
    .values({ application_id: application.id, key })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (ban) await memory.database.insertInto("rule_ban").values({ rule_id: rule.id, duration_seconds: null }).execute();
  const { id } = await memory.database
    .insertInto("penalty")
    .values({ rule_id: rule.id, created_at: new Date(0), ends_at: endsAt })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (identifierId)
    await memory.database
      .insertInto("penalty_identifier")
      .values({ penalty_id: id, identifier_id: identifierId })
      .execute();
  if (contactId)
    await memory.database.insertInto("penalty_contact").values({ penalty_id: id, contact_id: contactId }).execute();
  return id;
};

test("changes the Identifier and frees the old one at once", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  const result = await changeIdentifier(memory.database, { accountId: ana.accountId, value: "Ana-Pires" });
  expect(result).toEqual({ changed: true, identifierId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  expect((await identifierOf(ana.accountId)).value).toBe("Ana-Pires");
  expect(
    await memory.database.selectFrom("identifier").select("id").where("id", "=", ana.identifierId).execute(),
  ).toEqual([]);
  expect((await changeIdentifier(memory.database, { accountId: bea.accountId, value: "ana" })).changed).toBe(true);
});

test("a change of writing keeps the same Identifier", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  expect(await changeIdentifier(memory.database, { accountId: ana.accountId, value: "ANA" })).toEqual({
    changed: true,
    identifierId: ana.identifierId,
  });
  expect(await identifierOf(ana.accountId)).toEqual({ id: ana.identifierId, value: "ANA" });
});

test("refuses an invalid Identifier, one taken, or one held by someone else's Penalty", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  await createTestAccount(memory.database, "bea");
  expect(await changeIdentifier(memory.database, { accountId: ana.accountId, value: "a--" })).toEqual({
    changed: false,
    reason: "invalid",
  });
  expect(await changeIdentifier(memory.database, { accountId: ana.accountId, value: "Bea" })).toEqual({
    changed: false,
    reason: "taken",
  });
  const held = await claimIdentifier(memory.database, { value: "held", contactIds: [] });
  await penalty(ana.accountId, "spam", {
    ban: false,
    endsAt: null,
    identifierId: held.claimed ? held.identifierId : "",
  });
  expect(await changeIdentifier(memory.database, { accountId: ana.accountId, value: "held" })).toEqual({
    changed: false,
    reason: "penalty",
  });
});

test("a Ban blocks the change", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  await penalty(owner.accountId, "spam", { ban: true, endsAt: null, contactId: ana.contactId });
  expect(await changeIdentifier(memory.database, { accountId: ana.accountId, value: "other" })).toEqual({
    changed: false,
    reason: "ban",
  });
  expect((await identifierOf(ana.accountId)).value).toBe("ana");
});

test("a Penalty that isn't a Ban moves to the new Identifier; an ended Ban keeps the old one until the cleanup", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const warning = await penalty(owner.accountId, "rudeness", {
    ban: false,
    endsAt: null,
    identifierId: ana.identifierId,
  });
  const result = await changeIdentifier(memory.database, { accountId: ana.accountId, value: "second", now: 0 });
  if (!result.changed) throw new Error(result.reason);
  expect(
    await memory.database.selectFrom("penalty_identifier").select(["penalty_id", "identifier_id"]).execute(),
  ).toEqual([{ penalty_id: warning, identifier_id: result.identifierId }]);
  expect(await memory.database.selectFrom("identifier").select("value").orderBy("value").execute()).toEqual([
    { value: "owner" },
    { value: "second" },
  ]);
  await penalty(owner.accountId, "old-ban", { ban: true, endsAt: new Date(1_000), identifierId: result.identifierId });
  const again = await changeIdentifier(memory.database, { accountId: ana.accountId, value: "third", now: 5_000 });
  if (!again.changed) throw new Error(again.reason);
  expect(await memory.database.selectFrom("identifier").select("value").orderBy("value").execute()).toEqual([
    { value: "owner" },
    { value: "second" },
    { value: "third" },
  ]);
});
