import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { readTestIdentifiers } from "@sharadox/account-web-library/test-stored-value";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { setAccountIdentifier } from "@sharadox/account-web-library/identifier-set";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

const identifierOf = async (accountId: string) => {
  const { id, value_ciphertext } = await memory.database
    .selectFrom("account_identifier")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select(["identifier.id", "identifier.value_ciphertext"])
    .where("account_identifier.account_id", "=", accountId)
    .executeTakeFirstOrThrow();
  return { id, value: await decryptIdentifierValue(keyring, value_ciphertext) };
};

/** An issued Punishment of a Rule of the `shop` Application (a Ban when `ban`), attached to the given Identifier. */
const punishment = async (
  ownerId: string,
  key: string,
  { ban, endsAt, identifierId }: { ban: boolean; endsAt: Date | null; identifierId: string },
) => {
  const applicationId = await createTestApplication(memory.database, ownerId, "shop");
  const rule = await createTestRule(memory.database, {
    applicationId,
    identifier: key,
    punishment: ban ? "ban" : "warning",
  });
  return issueTestPunishment(memory.database, { rule, identifierIds: [identifierId], createdAt: new Date(0), endsAt });
};

test("changes the Identifier and frees the old one at once", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  const result = await setAccountIdentifier(memory.database, { keyring, accountId: ana.accountId, value: "Ana-Pires" });
  expect(result).toEqual({ changed: true, identifierId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  expect((await identifierOf(ana.accountId)).value).toBe("Ana-Pires");
  expect(
    await memory.database.selectFrom("identifier").select("id").where("id", "=", ana.identifierId).execute(),
  ).toEqual([]);
  expect(
    (await setAccountIdentifier(memory.database, { keyring, accountId: bea.accountId, value: "ana" })).changed,
  ).toBe(true);
});

test("writing it differently keeps the same Identifier", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  expect(await setAccountIdentifier(memory.database, { keyring, accountId: ana.accountId, value: "ANA" })).toEqual({
    changed: true,
    identifierId: ana.identifierId,
  });
  expect(await identifierOf(ana.accountId)).toEqual({ id: ana.identifierId, value: "ANA" });
});

test("refuses an invalid Identifier, one taken, or one held by someone else's Punishment", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  await createTestAccount(memory.database, "bea");
  expect(await setAccountIdentifier(memory.database, { keyring, accountId: ana.accountId, value: "a--" })).toEqual({
    changed: false,
    reason: "invalid",
  });
  expect(await setAccountIdentifier(memory.database, { keyring, accountId: ana.accountId, value: "Bea" })).toEqual({
    changed: false,
    reason: "taken",
  });
  const held = await claimIdentifier(memory.database, { keyring, value: "held", contactIds: [] });
  await punishment(ana.accountId, "spam", {
    ban: false,
    endsAt: null,
    identifierId: held.claimed ? held.identifierId : "",
  });
  expect(await setAccountIdentifier(memory.database, { keyring, accountId: ana.accountId, value: "held" })).toEqual({
    changed: false,
    reason: "punishment",
  });
});

test("every issued Punishment moves to the new Identifier, a Ban too; one held by both keeps one link", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const warning = await punishment(owner.accountId, "rudeness", {
    ban: false,
    endsAt: null,
    identifierId: ana.identifierId,
  });
  const ban = await punishment(owner.accountId, "spam", { ban: true, endsAt: null, identifierId: ana.identifierId });
  const links = () =>
    memory.database
      .selectFrom("issued_punishment_identifier")
      .select(["issued_punishment_id", "identifier_id"])
      .orderBy("issued_punishment_id")
      .execute();
  const result = await setAccountIdentifier(memory.database, {
    keyring,
    accountId: ana.accountId,
    value: "second",
    now: 0,
  });
  if (!result.changed) throw new Error(result.reason);
  expect(await links()).toEqual(
    [warning, ban].sort().map((id) => ({ issued_punishment_id: id, identifier_id: result.identifierId })),
  );
  expect(await readTestIdentifiers(memory.database)).toEqual(["owner", "second"]);
  // One attached to the old and the new Identifier at once (the new one freed by an earlier change) keeps one link.
  const third = await claimIdentifier(memory.database, { keyring, value: "third", contactIds: [] });
  if (!third.claimed) throw new Error(third.reason);
  await memory.database
    .insertInto("issued_punishment_identifier")
    .values({ issued_punishment_id: warning, identifier_id: third.identifierId })
    .execute();
  // Ana may take it: the Punishment holding it is attached to her Contact too.
  await memory.database
    .insertInto("issued_punishment_contact")
    .values({ issued_punishment_id: warning, contact_id: ana.contactId })
    .execute();
  const again = await setAccountIdentifier(memory.database, {
    keyring,
    accountId: ana.accountId,
    value: "third",
    now: 5_000,
  });
  expect(again).toEqual({ changed: true, identifierId: third.identifierId });
  expect(await links()).toEqual(
    [warning, ban].sort().map((id) => ({ issued_punishment_id: id, identifier_id: third.identifierId })),
  );
});
