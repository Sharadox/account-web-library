import { encryptPunishmentReviewStatement } from "@sharadox/account-web-library/punishment-review-statement-field";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { disableCommunication } from "@sharadox/account-web-library/communication-disabled";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { recordActivity } from "@sharadox/account-web-library/account-activity";
import { exportAccount } from "@sharadox/account-web-library/account-export";
import { identifierRowId } from "@sharadox/account-web-library/identifier-row";
import { setAvatar } from "@sharadox/account-web-library/avatar-set";
import { createTestImage } from "@sharadox/account-web-library/test-image";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestAction, createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { TEST_ACCOUNT_KEY, TEST_ACCOUNT_SETUP } from "@sharadox/account-web-library/test-account-key";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const at = (milliseconds: number) => new Date(milliseconds).toISOString();
const png = await createTestImage("png");

test("a new account: its Name, Identifier, Email and Contact Authentication Method, and nothing else", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana", { now: 1_000 });
  const exported = await exportAccount(test_.server.database, { keyring, accountId: ana.accountId, now: 2_000 });
  expect(exported).toEqual({
    exportedAt: at(2_000),
    account: { name: "Ana", createdAt: at(1_000), lastActiveOn: "1970-01-01" },
    identifier: "Ana",
    emails: [{ address: "ana@example.com", required: false, createdAt: expect.any(String) }],
    authenticationMethods: [{ type: "email", required: false, createdAt: expect.any(String) }],
    accesses: [],
    roles: [],
    applications: [],
    applicationAccounts: [],
    communications: [],
    disabledCommunications: [],
    language: "en",
    avatar: null,
    issuedPunishments: [],
    encryption: { setUp: false, generation: null },
    contributions: [],
  });
  expect(JSON.parse(JSON.stringify(exported))).toEqual(exported);
  expect(
    await exportAccount(test_.server.database, { keyring, accountId: "01900000-0000-7000-8000-000000000000" }),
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
  const actionId = await createTestAction(database, {
    applicationId: application.id,
    identifier: "order",
    ways: ["read", "delete"],
  });
  const role = await database
    .insertInto("role")
    .values({ application_id: application.id, identifier: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database.insertInto("account_role").values({ account_id: ana.accountId, role_id: role.id }).execute();
  await createAccess(database, {
    type: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(database, ana.accountId),
    now: 4_000,
  });
  await createAccess(database, {
    type: "human",
    accountId: ana.accountId,
    now: 5_000,
    expiresAt: new Date(9_000_000_000_000),
    authorizations: [
      { actionId, way: "delete" },
      { actionId, way: "read" },
    ],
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
        communication_id: await identifierRowId(database, "communication", "welcome"),
        created_at: new Date(7_000),
      },
      {
        account_id: ana.accountId,
        application_id: application.id,
        communication_id: await identifierRowId(database, "communication", "contact-added"),
        created_at: new Date(8_000),
      },
    ])
    .returning("id")
    .execute();
  expect(unread).toBeDefined();
  await database
    .insertInto("application_communication_read")
    .values({ application_communication_id: read!.id, created_at: new Date(8_500) })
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
    .updateTable("account_language")
    .set({ language_id: database.selectFrom("language").select("id").where("identifier", "=", "pt") })
    .where("account_id", "=", ana.accountId)
    .execute();
  await setAvatar(test_.server, { accountId: ana.accountId, bytes: png, contentType: "image/png", now: 9_000 });
  const rule = await createTestRule(database, { applicationId: application.id, identifier: "spam" });
  const issuedPunishmentId = await issueTestPunishment(database, {
    rule,
    contactIds: [ana.contactId],
    createdAt: new Date(10_000),
  });
  const [first] = await database
    .insertInto("punishment_review")
    .values([
      {
        issued_punishment_id: issuedPunishmentId,
        statement_ciphertext: await encryptPunishmentReviewStatement(keyring, "It wasn't me."),
        created_at: new Date(11_000),
      },
      {
        issued_punishment_id: issuedPunishmentId,
        statement_ciphertext: await encryptPunishmentReviewStatement(keyring, "Really."),
        created_at: new Date(12_000),
      },
    ])
    .returning("id")
    .execute();
  await database.transaction().execute(async (transaction) => {
    const decision = await transaction
      .insertInto("punishment_review_decision")
      .values({ punishment_review_id: first!.id, created_at: new Date(11_500) })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("punishment_review_decision_upheld")
      .values({ punishment_review_decision_id: decision.id })
      .execute();
  });

  await recordActivity(database, { accountId: ana.accountId, now: Date.UTC(2026, 11, 6) });
  const exported = await exportAccount(database, { keyring, accountId: ana.accountId, now: 20_000 });
  expect(exported).toMatchObject({
    account: { lastActiveOn: "2026-12-06" },
    authenticationMethods: [
      { type: "email", required: false },
      { type: "authenticator-application", required: true, createdAt: expect.any(String) },
    ],
    accesses: [
      {
        createdAt: at(4_000),
        expiresAt: null,
        authenticatedAt: null,
        type: "application",
        applicationIdentifier: "example",
        authorizations: [],
      },
      {
        createdAt: at(5_000),
        expiresAt: at(9_000_000_000_000),
        authenticatedAt: at(5_000),
        type: "human",
        applicationIdentifier: "example",
        authorizations: [
          { applicationIdentifier: "example", actionIdentifier: "order", way: "read" },
          { applicationIdentifier: "example", actionIdentifier: "order", way: "delete" },
        ],
      },
    ],
    roles: [{ applicationIdentifier: "example", roleIdentifier: "index" }],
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
    issuedPunishments: [
      {
        applicationIdentifier: "example",
        punishmentIdentifier: "ban",
        ruleIdentifier: "spam",
        roleIdentifiers: ["ban"],
        createdAt: at(10_000),
        endsAt: null,
        reviews: [
          { statement: "It wasn't me.", createdAt: at(11_000), decision: { outcome: "upheld", decidedAt: at(11_500) } },
          { statement: "Really.", createdAt: at(12_000), decision: null },
        ],
      },
    ],
    encryption: { setUp: false, generation: null },
    contributions: [],
  });
  const text = JSON.stringify(exported);
  expect(text).not.toContain("v1.secret");
  expect(text).not.toContain("token");
  expect(text).not.toContain("hash");
});

test("what other Applications keep about the account comes in the same download, each under its Application; one that fails fails it", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana", { now: 1_000 });
  const asked: unknown[] = [];
  const exported = await exportAccount(test_.server.database, {
    keyring,
    accountId: ana.accountId,
    now: 2_000,
    contributions: [
      {
        applicationIdentifier: "platform",
        read: async (question) => {
          asked.push(question);
          return { jobs: [{ number: "2026-0001" }] };
        },
      },
      { applicationIdentifier: "shop", read: async () => null },
    ],
  });
  expect(asked).toEqual([{ accountId: ana.accountId, now: 2_000 }]);
  expect(exported!.contributions).toEqual([
    { applicationIdentifier: "platform", data: { jobs: [{ number: "2026-0001" }] } },
    { applicationIdentifier: "shop", data: null },
  ]);
  await expect(
    exportAccount(test_.server.database, {
      keyring,
      accountId: ana.accountId,
      contributions: [{ applicationIdentifier: "platform", read: () => Promise.reject(new Error("down")) }],
    }),
  ).rejects.toThrow("down");
  // An account that doesn't exist asks nobody.
  asked.length = 0;
  expect(
    await exportAccount(test_.server.database, {
      keyring,
      accountId: "01900000-0000-7000-8000-000000000000",
      contributions: [{ applicationIdentifier: "platform", read: async (question) => asked.push(question) }],
    }),
  ).toBeUndefined();
  expect(asked).toEqual([]);
});

test("passkeys as their own type, and whether encryption is set up, never its keys or wraps", async () => {
  const ana = await createTestAccount(test_.server.database, "ana", { now: 1_000 });
  const { passkeyId } = await registerTestPasskey(test_.server, ana.accountId);
  await registerTestPasskey(test_.server, ana.accountId, { prf: false });
  await createAccountKey(test_.server.database, {
    accountId: ana.accountId,
    ...TEST_ACCOUNT_SETUP,
    passkeyWrap: { passkeyId, salt: TEST_ACCOUNT_KEY.salt, wrappedKey: TEST_ACCOUNT_KEY.wrappedKey },
  });
  const exported = (await exportAccount(test_.server.database, { keyring, accountId: ana.accountId }))!;
  expect(exported.authenticationMethods.map(({ type }) => type)).toEqual(["email", "passkey", "passkey"]);
  expect(exported.encryption).toEqual({ setUp: true, generation: 1 });
  const text = JSON.stringify(exported);
  for (const value of Object.values(TEST_ACCOUNT_KEY)) expect(text).not.toContain(value);
});
