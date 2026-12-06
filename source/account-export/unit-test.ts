import { afterEach, beforeEach, expect, test } from "vitest";
import { disableCommunication } from "@sharadox/account-web-library/communication-disabled";
import { createAccess } from "@sharadox/account-web-library/access-creation";
import { recordActivity } from "@sharadox/account-web-library/account-activity";
import { exportAccount } from "@sharadox/account-web-library/account-export";
import { findKindId, kindId } from "@sharadox/account-web-library/kind";
import { setAvatar } from "@sharadox/account-web-library/avatar-change";
import { createTestImage } from "@sharadox/account-web-library/test-image";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule } from "@sharadox/account-web-library/test-rule";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const at = (milliseconds: number) => new Date(milliseconds).toISOString();
const png = await createTestImage("png");

test("a new account: its Name, Identifier, Email and Contact Authentication Method, and nothing else", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana", { now: 1_000 });
  const exported = await exportAccount(test_.server.database, { accountId: ana.accountId, now: 2_000 });
  expect(exported).toEqual({
    exportedAt: at(2_000),
    account: { name: "Ana", createdAt: at(1_000), lastActiveOn: "1970-01-01" },
    identifier: "Ana",
    emails: [{ address: "ana@example.com", required: false, createdAt: expect.any(String) }],
    authenticationMethods: [{ kind: "email", required: false, createdAt: expect.any(String) }],
    accesses: [],
    authorizationGroups: [],
    applications: [],
    applicationAccounts: [],
    communications: [],
    disabledCommunications: [],
    language: null,
    avatar: null,
    punishments: [],
  });
  expect(JSON.parse(JSON.stringify(exported))).toEqual(exported);
  expect(
    await exportAccount(test_.server.database, { accountId: "01900000-0000-7000-8000-000000000000" }),
  ).toBeUndefined();
});

test("everything the model keeps about the account, never a secret or a token", async () => {
  const ana = await createTestAccount(test_.server.database, "ana", { now: 1_000 });
  const database = test_.server.database;
  const application = await database
    .insertInto("application")
    .values({ identifier: "example", owner_account_id: ana.accountId, created_at: new Date(3_000) })
    .returning("id")
    .executeTakeFirstOrThrow();
  const action = await database
    .insertInto("action")
    .values({ application_id: application.id, identifier: "order" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const group = await database
    .insertInto("authorization_group")
    .values({ application_id: application.id, identifier: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("account_authorization_group")
    .values({ account_id: ana.accountId, authorization_group_id: group.id })
    .execute();
  await createAccess(database, {
    accountId: ana.accountId,
    applicationId: await createTestApplication(database, ana.accountId),
    now: 4_000,
  });
  await createAccess(database, {
    accountId: ana.accountId,
    now: 5_000,
    expiresAt: new Date(9_000_000_000_000),
    actionIds: [action.id],
    applicationId: application.id,
    authenticatedAt: new Date(5_000),
  });
  const device = await database.transaction().execute(async (transaction) => {
    const method = await transaction
      .insertInto("authentication_method")
      .values({ account_id: ana.accountId, created_at: new Date(Date.now() + 60_000) })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("required_authentication_method")
      .values({ authentication_method_id: method.id })
      .execute();
    const part = await transaction
      .insertInto("device_authentication_method")
      .values({ authentication_method_id: method.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("authenticator_application")
      .values({ device_authentication_method_id: part.id, secret_ciphertext: "v1.secret" })
      .execute();
    return method.id;
  });
  expect(device).toBeDefined();
  const [unread, read] = await database
    .insertInto("application_communication")
    .values([
      {
        account_id: ana.accountId,
        application_id: application.id,
        communication_id: await kindId(database, "communication", "welcome"),
        created_at: new Date(7_000),
      },
      {
        account_id: ana.accountId,
        application_id: application.id,
        communication_id: await kindId(database, "communication", "contact-added"),
        created_at: new Date(8_000),
      },
    ])
    .returning("id")
    .execute();
  expect(unread).toBeDefined();
  await database
    .insertInto("application_communication_read")
    .values({ application_communication_id: read!.id, read_at: new Date(8_500) })
    .execute();
  const off = { accountId: ana.accountId, identifier: "inactivity-warning" };
  await disableCommunication(database, { ...off, type: "application", applicationId: application.id });
  await disableCommunication(database, { ...off, type: "contact", contactId: ana.contactId });
  await disableCommunication(database, {
    ...off,
    identifier: "contact-added",
    type: "contact",
    contactId: ana.contactId,
  });
  await database
    .insertInto("account_language")
    .values({ account_id: ana.accountId, language_id: await kindId(database, "language", "pt") })
    .execute();
  await setAvatar(test_.server, { accountId: ana.accountId, bytes: png, contentType: "image/png", now: 9_000 });
  const rule = await createTestRule(database, {
    applicationId: application.id,
    identifier: "spam",
    type: "ban",
    seconds: null,
  });
  const punishment = await database
    .insertInto("punishment")
    .values({
      rule_id: rule.id,
      punishment_type_id: rule.punishment_type_id,
      created_at: new Date(10_000),
      ends_at: null,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("punishment_contact")
    .values({ punishment_id: punishment.id, contact_id: ana.contactId })
    .execute();
  const [first] = await database
    .insertInto("punishment_review")
    .values([
      { punishment_id: punishment.id, statement: "It wasn't me.", created_at: new Date(11_000) },
      { punishment_id: punishment.id, statement: "Really.", created_at: new Date(12_000) },
    ])
    .returning("id")
    .execute();
  await database
    .insertInto("punishment_review_decision")
    .values({
      punishment_review_id: first!.id,
      punishment_review_outcome_id: (await findKindId(database, "punishment_review_outcome", "upheld"))!,
      decided_at: new Date(11_500),
    })
    .execute();

  await recordActivity(database, { accountId: ana.accountId, now: Date.UTC(2026, 11, 6) });
  const exported = await exportAccount(database, { accountId: ana.accountId, now: 20_000 });
  expect(exported).toMatchObject({
    account: { lastActiveOn: "2026-12-06" },
    authenticationMethods: [
      { kind: "email", required: false },
      { kind: "authenticator-application", required: true, createdAt: expect.any(String) },
    ],
    accesses: [
      { createdAt: at(4_000), expiresAt: null, authenticatedAt: null, applicationIdentifier: "example", actions: [] },
      {
        createdAt: at(5_000),
        expiresAt: at(9_000_000_000_000),
        authenticatedAt: at(5_000),
        applicationIdentifier: "example",
        actions: [{ applicationIdentifier: "example", actionIdentifier: "order" }],
      },
    ],
    authorizationGroups: [{ applicationIdentifier: "example", groupIdentifier: "index" }],
    applications: [{ identifier: "example", createdAt: at(3_000) }],
    applicationAccounts: [{ applicationIdentifier: "example", createdAt: expect.any(String) }],
    communications: [
      { applicationIdentifier: "example", identifier: "welcome", createdAt: at(7_000), readAt: null },
      { applicationIdentifier: "example", identifier: "contact-added", createdAt: at(8_000), readAt: at(8_500) },
    ],
    disabledCommunications: [
      { identifier: "contact-added", type: "contact", applicationIdentifier: null, address: "ana@example.com" },
      { identifier: "inactivity-warning", type: "application", applicationIdentifier: "example", address: null },
      { identifier: "inactivity-warning", type: "contact", applicationIdentifier: null, address: "ana@example.com" },
    ],
    language: "pt",
    avatar: { contentType: "image/png", byteSize: png.length, createdAt: at(9_000) },
    punishments: [
      {
        applicationIdentifier: "example",
        ruleIdentifier: "spam",
        type: "ban",
        createdAt: at(10_000),
        endsAt: null,
        reviews: [
          { statement: "It wasn't me.", createdAt: at(11_000), decision: { outcome: "upheld", decidedAt: at(11_500) } },
          { statement: "Really.", createdAt: at(12_000), decision: null },
        ],
      },
    ],
  });
  const text = JSON.stringify(exported);
  expect(text).not.toContain("v1.secret");
  expect(text).not.toContain("token");
  expect(text).not.toContain("hash");
});
