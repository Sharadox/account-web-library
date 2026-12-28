import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccess } from "@sharadox/account-web-library/access-read";
import {
  readAccountApplicationEntry,
  readApplicationEntry,
} from "@sharadox/account-web-library/application-entry-read";
import { addAccountRole, createRole } from "@sharadox/account-web-library/role";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let calendarId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "owner")).accountId;
  calendarId = await createTestApplication(context.server.database, owner, "calendar");
});
afterEach(() => context.close());

const accessOf = async (accountId: string) => {
  const { database } = context.server;
  const { token } = await createAccess(database, { type: "human", accountId, applicationId: calendarId });
  return (await readAccess(database, { applicationIdentifier: "calendar", token }))!;
};

test("open unless the Application is closed and the account isn't let in by its entry Role", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const entry = (access: Awaited<ReturnType<typeof accessOf>>) =>
    readApplicationEntry(database, { access, applicationIdentifier: "Calendar" });
  expect(await entry(await accessOf(ana.accountId))).toBe("open");
  await database.insertInto("application_closed").values({ application_id: calendarId }).execute();
  // Closed without an entry Role: no one gets in.
  expect(await entry(await accessOf(owner))).toBe("closed");
  const actor = { actorAccountId: owner, applicationId: calendarId };
  const role = await createRole(database, { ...actor, identifier: "calendar-entry" });
  if (!role.created) throw new Error(role.reason);
  await database.insertInto("role_entry").values({ role_id: role.roleId, application_id: calendarId }).execute();
  await addAccountRole(database, { ...actor, roleIdentifier: "calendar-entry", accountId: owner });
  expect(await entry(await accessOf(owner))).toBe("open");
  expect(await entry(await accessOf(ana.accountId))).toBe("closed");
  expect(await readAccountApplicationEntry(database, { accountId: ana.accountId, applicationId: calendarId })).toBe(
    "closed",
  );
  // An issued Punishment giving the entry Role lets in too, while in force.
  const rule = await createTestRule(database, {
    applicationId: calendarId,
    identifier: "trial",
    punishment: "calendar-entry",
  });
  await issueTestPunishment(database, { rule, contactIds: [ana.contactId], endsAt: new Date(10_000) });
  expect(
    await readAccountApplicationEntry(database, { accountId: ana.accountId, applicationId: calendarId, now: 5_000 }),
  ).toBe("open");
  expect(
    await readAccountApplicationEntry(database, { accountId: ana.accountId, applicationId: calendarId, now: 20_000 }),
  ).toBe("closed");
  await addAccountRole(database, { ...actor, roleIdentifier: "calendar-entry", accountId: ana.accountId });
  expect(await entry(await accessOf(ana.accountId))).toBe("open");
  // No such Application (not set up yet, as on a production database before its owner's first sign-in): closed to
  // everyone, so a gate that isn't there yet never lets anyone in.
  expect(
    await readApplicationEntry(database, { access: await accessOf(ana.accountId), applicationIdentifier: "nowhere" }),
  ).toBe("closed");
  expect(
    await readApplicationEntry(database, { access: await accessOf(owner), applicationIdentifier: "nowhere" }),
  ).toBe("closed");
  expect(
    await readAccountApplicationEntry(database, {
      accountId: owner,
      applicationId: "01900000-0000-7000-8000-000000000000",
    }),
  ).toBe("closed");
});
