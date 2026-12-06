import { afterEach, beforeEach, expect, test } from "vitest";
import { sql } from "kysely";
import { recordActivity } from "@sharadox/account-web-library/account-activity";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { setAccountLanguage } from "@sharadox/account-web-library/account-language";
import {
  handleInactiveAccounts,
  INACTIVITY_WARNING_COMMUNICATION,
} from "@sharadox/account-web-library/account-inactivity";
import { disableCommunication, isCommunicationEnabled } from "@sharadox/account-web-library/communication-disabled";
import { disableCommunicationFromLink } from "@sharadox/account-web-library/communication-disabling-link";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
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

const warnings = async () =>
  (
    await context.server.database
      .selectFrom("inactivity_warning")
      .innerJoin("account_identifier", "account_identifier.account_id", "inactivity_warning.account_id")
      .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
      .innerJoin(
        "inactivity_warning_stage",
        "inactivity_warning_stage.id",
        "inactivity_warning.inactivity_warning_stage_id",
      )
      .select(["identifier.value", "inactivity_warning_stage.months_before_deletion"])
      .orderBy("identifier.value")
      .orderBy("inactivity_warning_stage.months_before_deletion")
      .execute()
  ).map(({ value, months_before_deletion }) => `${value}:${months_before_deletion}`);

test("the Communication of inactivity warnings", () => {
  expect(INACTIVITY_WARNING_COMMUNICATION).toBe("inactivity-warning");
});

test("warns 6, 3 and 1 months before, each once, and deletes accounts idle for two years", async () => {
  const { server, notices } = context;
  await idle("fresh", "2030-01-01");
  const six = await idle("six", "2028-12-15");
  await idle("three", "2028-09-15");
  await idle("one", "2028-07-01");
  const gone = await idle("gone", "2028-06-15");
  const quiet = (await createTestAccount(server.database, "quiet")).accountId;
  await sql`update account set created_at = '2028-11-01T23:30:00Z' where id = ${quiet}`.execute(server.database);
  await disableCommunication(server.database, { accountId: quiet, identifier: "inactivity-warning" });
  const second = await findOrCreateEmailContact(server.database, "six-too@example.com");
  await linkContact(server.database, { accountId: six, contactId: second.contactId });
  // Each account in its own language: "six" chose European Portuguese, the others none (English).
  server.application = { ...server.application, languages: ["pt-PT"] };
  await setUpAccountApplication(server, { ownerAccountId: quiet });
  await setAccountLanguage(server, { accountId: six, language: "pt-PT" });
  expect(await handleInactiveAccounts(server, { now: JUNE_FIFTEENTH_2030 })).toEqual({
    inactiveAccountsDeleted: 1,
    inactivityWarnings: 3,
    inactivityWarningsFailed: 0,
  });
  expect(await server.database.selectFrom("account").select("id").where("id", "=", gone).execute()).toEqual([]);
  expect(await warnings()).toEqual(["one:1", "one:3", "one:6", "quiet:6", "six:6", "three:3", "three:6"]);
  // Account by account, in the order they were created; the most urgent warning only.
  expect(notices.map(({ address, language, notice }) => ({ address, language, ...notice, ticket: "…" }))).toEqual(
    [
      { address: "six-too@example.com", language: "pt-PT", monthsLeft: 6, deletionOn: "2030-12-15" },
      { address: "six@example.com", language: "pt-PT", monthsLeft: 6, deletionOn: "2030-12-15" },
      { address: "three@example.com", language: "en", monthsLeft: 3, deletionOn: "2030-09-15" },
      { address: "one@example.com", language: "en", monthsLeft: 1, deletionOn: "2030-07-01" },
    ].map((expected) => ({ ...expected, kind: "inactivity-warning", ticket: "…" })),
  );
  // Each warning once, whatever runs again.
  notices.length = 0;
  expect(await handleInactiveAccounts(server, { now: JUNE_FIFTEENTH_2030 + 86_400_000 })).toEqual({
    inactiveAccountsDeleted: 0,
    inactivityWarnings: 0,
    inactivityWarningsFailed: 0,
  });
  expect(notices).toEqual([]);
  // Three months later: "three" and "one" reach two years; "six" gets its next warning; "quiet" turned them off.
  expect(await handleInactiveAccounts(server, { now: Date.UTC(2030, 8, 15) })).toEqual({
    inactiveAccountsDeleted: 2,
    inactivityWarnings: 1,
    inactivityWarningsFailed: 0,
  });
  expect(await warnings()).toEqual(["quiet:3", "quiet:6", "six:3", "six:6"]);
  // The link in the email turns the warnings off without a Sign In.
  const [toSix] = notices.filter(({ address }) => address === "six@example.com");
  expect(toSix).toMatchObject({ language: "pt-PT", notice: { monthsLeft: 3 } });
  if (toSix?.notice.kind !== "inactivity-warning") throw new Error("no warning");
  expect(
    await disableCommunicationFromLink(server, { ticket: toSix.notice.ticket, now: Date.UTC(2030, 8, 15) }),
  ).toEqual({ disabled: true, identifier: "inactivity-warning" });
  expect(await isCommunicationEnabled(server.database, { accountId: six, identifier: "inactivity-warning" })).toBe(
    false,
  );
});

test("an active account starts a new idle period", async () => {
  const { server, notices } = context;
  const ana = await idle("ana", "2028-12-15");
  await handleInactiveAccounts(server, { now: JUNE_FIFTEENTH_2030 });
  expect(await warnings()).toEqual(["ana:6"]);
  await recordActivity(server.database, { accountId: ana, now: JUNE_FIFTEENTH_2030 });
  expect(await warnings()).toEqual([]);
  expect(await handleInactiveAccounts(server, { now: Date.UTC(2031, 11, 15) })).toMatchObject({
    inactivityWarnings: 1,
  });
  expect(notices.map(({ notice }) => notice)).toMatchObject([
    { monthsLeft: 6, deletionOn: "2030-12-15" },
    { monthsLeft: 6, deletionOn: "2032-06-15" },
  ]);
  expect(notices[1]!.language).toBe("en");
});

test("a warning that couldn't be sent is tried again on the next run", async () => {
  const { server, notices } = context;
  await idle("ana", "2028-12-15");
  const failing = {
    ...server,
    emailChannel: {
      ...server.emailChannel,
      notify: async () => {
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
  expect(notices).toHaveLength(1);
});

test("runs now by default", async () => {
  await createTestAccount(context.server.database, "ana");
  expect(await handleInactiveAccounts(context.server)).toEqual({
    inactiveAccountsDeleted: 0,
    inactivityWarnings: 0,
    inactivityWarningsFailed: 0,
  });
});
