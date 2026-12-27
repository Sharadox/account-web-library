import { encryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { readTestEmails, readTestIdentifiers } from "@sharadox/account-web-library/test-stored-value";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { runAccountMaintenance } from "@sharadox/account-web-library/account-maintenance";
import { createAuthenticationCode } from "@sharadox/account-web-library/authentication-code";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("deletes what has no use anymore, and keeps the rest", async () => {
  const database = test_.server.database;
  const ana = await createTestAccount(database, "ana");
  // Expired and live codes, Accesses and authorization codes.
  const orphan = await findOrCreateEmailContact(database, keyring, "orphan@example.com");
  await createAuthenticationCode(database, { contactId: ana.contactId, secret: test_.server.secret, now: 0 });
  await createAccess(database, {
    type: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(database, ana.accountId),
    expiresAt: new Date(1_000),
    now: 0,
  });
  await createAccess(database, {
    type: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(database, ana.accountId),
  });
  const application = await database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("authorization_code")
    .values({
      application_id: application.id,
      account_id: ana.accountId,
      code_hash: "h",
      code_challenge: "a".repeat(43),
      expires_at: new Date(1_000),
    })
    .execute();
  // An ended Punishment holding an Identifier and a Contact without an account; an active one holding others.
  const rule = await createTestRule(database, {
    applicationId: application.id,
    identifier: "spam",
    punishment: "warning",
  });
  const [left, held] = await database
    .insertInto("identifier")
    .values([await encryptIdentifierValue(keyring, "left"), await encryptIdentifierValue(keyring, "held")])
    .returning("id")
    .execute();
  const kept = await findOrCreateEmailContact(database, keyring, "kept@example.com");
  const freed = await findOrCreateEmailContact(database, keyring, "freed@example.com");
  await issueTestPunishment(database, {
    rule,
    identifierIds: [left!.id],
    contactIds: [freed.contactId],
    createdAt: new Date(0),
    endsAt: new Date(1_000),
  });
  await issueTestPunishment(database, { rule, identifierIds: [held!.id], contactIds: [kept.contactId] });
  const leftover = "development/account/avatar/01900000-0000-7000-8000-000000000000.png";
  await test_.server.fileStorage.put(leftover, new Uint8Array([1]), "image/png");
  test_.server.fileStorage.modified.set(leftover, new Date(0));
  expect(await runAccountMaintenance(test_.server, { now: 700_000 })).toEqual({
    authenticationCodes: 1,
    accesses: 1,
    authorizationCodes: 1,
    issuedPunishments: 1,
    contacts: 2,
    identifiers: 1,
    rateLimitBuckets: 0,
    usedChallenges: 0,
    inactiveAccountsDeleted: 0,
    inactivityWarnings: 0,
    inactivityWarningsFailed: 0,
    orphanObjects: 0,
  });
  expect(await readTestEmails(database)).toEqual(["ana@example.com", "kept@example.com"]);
  expect(await readTestIdentifiers(database)).toEqual(["ana", "held"]);
  expect(await database.selectFrom("access").select("id").execute()).toHaveLength(1);
  expect(orphan.contactId).toBeDefined();
  expect(await runAccountMaintenance(test_.server)).toMatchObject({ accesses: 0, orphanObjects: 1 });
});

test("deletes accounts idle for two years and warns the others, in English unless they chose another language", async () => {
  const database = test_.server.database;
  const gone = await createTestAccount(database, "gone");
  const warned = await createTestAccount(database, "warned");
  await database
    .insertInto("account_activity")
    .values([
      { account_id: gone.accountId, active_on: "2028-06-15" },
      { account_id: warned.accountId, active_on: "2028-12-15" },
    ])
    .execute();
  expect(await runAccountMaintenance(test_.server, { now: Date.UTC(2030, 5, 15) })).toMatchObject({
    inactiveAccountsDeleted: 1,
    inactivityWarnings: 1,
    inactivityWarningsFailed: 0,
    contacts: 0,
  });
  expect(test_.communications).toMatchObject([
    { address: "warned@example.com", language: "en", content: { type: "inactivity-warning", monthsLeft: 6 } },
  ]);
  expect(await readTestEmails(database)).toEqual(["warned@example.com"]);
});
