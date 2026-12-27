import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { sql } from "kysely";
import { recordActivity } from "@sharadox/account-web-library/account-activity";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { INACTIVITY_WARNING_STAGES } from "@sharadox/account-web-library/inactivity-warning-stage";
import { setAccountLanguage } from "@sharadox/account-web-library/account-language";
import {
  handleInactiveAccounts,
  INACTIVITY_WARNING_COMMUNICATION,
} from "@sharadox/account-web-library/account-inactivity";
import { disableCommunication, isCommunicationEnabled } from "@sharadox/account-web-library/communication-disabled";
import { disableCommunicationFromLink } from "@sharadox/account-web-library/communication-disable-link";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const JUNE_FIFTEENTH_2030 = Date.UTC(2030, 5, 15, 3);

/** An account last active on a day. */
const idle = async (identifier: string, activeOn: string) => {
  const { accountId } = await createTestAccount(context.server.database, identifier);
  await context.server.database
    .insertInto("account_activity")
    .values({ account_id: accountId, active_on: activeOn })
    .execute();
  return accountId;
};

const warnings = async () => {
  const found: string[] = [];
  for (const { table, monthsBeforeDeletion } of INACTIVITY_WARNING_STAGES)
    for (const { value_ciphertext } of await context.server.database
      .selectFrom(table)
      .innerJoin(
        "account_identifier",
        "account_identifier.account_id",
        `${table}.account_id` as "inactivity_warning_one_month.account_id",
      )
      .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
      .select("identifier.value_ciphertext")
      .execute())
      found.push(`${await decryptIdentifierValue(keyring, value_ciphertext)}:${monthsBeforeDeletion}`);
  return found.sort();
};

test("the Communication of inactivity warnings", () => {
  expect(INACTIVITY_WARNING_COMMUNICATION).toBe("inactivity-warning");
});

test("warns 6, 3 and 1 months before, each once, and deletes accounts idle for two years", async () => {
  const { server, communications } = context;
  await idle("fresh", "2030-01-01");
  const six = await idle("six", "2028-12-15");
  await idle("three", "2028-09-15");
  await idle("one", "2028-07-01");
  const gone = await idle("gone", "2028-06-15");
  const quietAccount = await createTestAccount(server.database, "quiet");
  const quiet = quietAccount.accountId;
  // A row's creation time never changes (the audit trigger keeps it); a test sets it with the trigger off.
  await sql`alter table account disable trigger audit`.execute(server.database);
  await sql`update account set created_at = '2028-11-01T23:30:00Z' where id = ${quiet}`.execute(server.database);
  await sql`alter table account enable trigger audit`.execute(server.database);
  const off = { accountId: quiet, identifier: "inactivity-warning" };
  const applicationId = await createTestApplication(server.database, quiet);
  await joinTestApplication(server.database, { accountId: quiet, applicationId });
  await disableCommunication(server.database, { ...off, type: "application", applicationId });
  await disableCommunication(server.database, { ...off, type: "contact", contactId: quietAccount.contactId });
  const second = await findOrCreateEmailContact(server.database, keyring, "six-too@example.com");
  await linkContact(server.database, { accountId: six, contactId: second.contactId });
  // Each account in its own language: "six" chose European Portuguese, the others none (English).
  server.application = { ...server.application, languages: ["pt"] };
  await setUpAccountApplication(server, { ownerAccountId: quiet });
  await setAccountLanguage(server, { accountId: six, language: "pt" });
  expect(await handleInactiveAccounts(server, { now: JUNE_FIFTEENTH_2030 })).toEqual({
    inactiveAccountsDeleted: 1,
    inactivityWarnings: 3,
    inactivityWarningsFailed: 0,
  });
  expect(await server.database.selectFrom("account").select("id").where("id", "=", gone).execute()).toEqual([]);
  expect(await warnings()).toEqual(["one:1", "one:3", "one:6", "quiet:6", "six:6", "three:3", "three:6"]);
  // Account by account, in the order they were created, each account's Emails in the order they were added (the
  // database can't sort encrypted addresses); the most urgent warning only.
  expect(communications.map(({ address, language, content }) => ({ address, language, ...content }))).toEqual(
    [
      { address: "six@example.com", language: "pt", monthsLeft: 6, deletionOn: "2030-12-15" },
      { address: "six-too@example.com", language: "pt", monthsLeft: 6, deletionOn: "2030-12-15" },
      { address: "three@example.com", language: "en", monthsLeft: 3, deletionOn: "2030-09-15" },
      { address: "one@example.com", language: "en", monthsLeft: 1, deletionOn: "2030-07-01" },
    ].map((expected) => ({ ...expected, type: "inactivity-warning" })),
  );
  // And in the bell of each warned account but "quiet".
  expect(
    (
      await Promise.all(
        (
          await server.database
            .selectFrom("application_communication")
            .innerJoin("account_identifier", "account_identifier.account_id", "application_communication.account_id")
            .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
            .select("identifier.value_ciphertext")
            .execute()
        ).map(({ value_ciphertext }) => decryptIdentifierValue(keyring, value_ciphertext)),
      )
    ).sort(),
  ).toEqual(["one", "six", "three"]);
  // Each warning once, whatever runs again.
  communications.length = 0;
  expect(await handleInactiveAccounts(server, { now: JUNE_FIFTEENTH_2030 + 86_400_000 })).toEqual({
    inactiveAccountsDeleted: 0,
    inactivityWarnings: 0,
    inactivityWarningsFailed: 0,
  });
  expect(communications).toEqual([]);
  // Three months later: "three" and "one" reach two years; "six" gets its next warning; "quiet" turned them off.
  expect(await handleInactiveAccounts(server, { now: Date.UTC(2030, 8, 15) })).toEqual({
    inactiveAccountsDeleted: 2,
    inactivityWarnings: 1,
    inactivityWarningsFailed: 0,
  });
  expect(await warnings()).toEqual(["quiet:3", "quiet:6", "six:3", "six:6"]);
  // The link in the email turns the warnings off for that Email without a Sign In.
  const [toSix] = communications.filter(({ address }) => address === "six@example.com");
  expect(toSix).toMatchObject({ language: "pt", content: { monthsLeft: 3 } });
  expect(
    await disableCommunicationFromLink(server, { ticket: toSix!.disablingTicket!, now: Date.UTC(2030, 8, 15) }),
  ).toEqual({ disabled: true, identifier: "inactivity-warning" });
  const sixContact = await findOrCreateEmailContact(server.database, keyring, "six@example.com");
  const sixWarning = { accountId: six, identifier: "inactivity-warning" };
  expect(
    await isCommunicationEnabled(server.database, { ...sixWarning, type: "contact", contactId: sixContact.contactId }),
  ).toBe(false);
  expect(
    await isCommunicationEnabled(server.database, { ...sixWarning, type: "contact", contactId: second.contactId }),
  ).toBe(true);
});

test("an active account starts a new idle period", async () => {
  const { server, communications } = context;
  const ana = await idle("ana", "2028-12-15");
  await handleInactiveAccounts(server, { now: JUNE_FIFTEENTH_2030 });
  expect(await warnings()).toEqual(["ana:6"]);
  await recordActivity(server.database, { accountId: ana, now: JUNE_FIFTEENTH_2030 });
  expect(await warnings()).toEqual([]);
  expect(await handleInactiveAccounts(server, { now: Date.UTC(2031, 11, 15) })).toMatchObject({
    inactivityWarnings: 1,
  });
  expect(communications.map(({ content }) => content)).toMatchObject([
    { monthsLeft: 6, deletionOn: "2030-12-15" },
    { monthsLeft: 6, deletionOn: "2032-06-15" },
  ]);
  expect(communications[1]!.language).toBe("en");
});

test("a warning that couldn't be sent is tried again on the next run", async () => {
  const { server, communications } = context;
  const ana = await idle("ana", "2028-12-15");
  await setUpAccountApplication(server, { ownerAccountId: ana });
  const failing = {
    ...server,
    emailChannel: {
      ...server.emailChannel,
      communicate: async () => {
        throw new Error("delivery");
      },
    },
  };
  expect(await handleInactiveAccounts(failing, { now: JUNE_FIFTEENTH_2030 })).toEqual({
    inactiveAccountsDeleted: 0,
    inactivityWarnings: 0,
    inactivityWarningsFailed: 1,
  });
  expect(await warnings()).toEqual([]);
  expect((await handleInactiveAccounts(server, { now: JUNE_FIFTEENTH_2030 })).inactivityWarnings).toBe(1);
  expect(communications).toHaveLength(1);
  // Nothing went in the bell for the failed try.
  expect(await server.database.selectFrom("application_communication").select("id").execute()).toHaveLength(1);
});

test("runs now by default", async () => {
  await createTestAccount(context.server.database, "ana");
  expect(await handleInactiveAccounts(context.server)).toEqual({
    inactiveAccountsDeleted: 0,
    inactivityWarnings: 0,
    inactivityWarningsFailed: 0,
  });
});
