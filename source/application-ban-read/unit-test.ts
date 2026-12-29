import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { readApplicationBan } from "@sharadox/account-web-library/application-ban-read";
import { addAccountRole, createRole } from "@sharadox/account-web-library/role";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let platformId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "owner")).accountId;
  platformId = await createTestApplication(context.server.database, owner, "platform");
});
afterEach(() => context.close());

const accessOf = async (accountId: string) => {
  const { database } = context.server;
  const { token } = await createAccess(database, { type: "human", accountId, applicationId: platformId });
  return (await readAccess(database, { applicationIdentifier: "platform", token }))!;
};

test("banned while the account holds the Application's Ban Role (<rolePrefix>-ban), given or by a Punishment in force", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const rui = await createTestAccount(database, "rui");
  const banned = async (accountId: string, now?: number) =>
    readApplicationBan(database, {
      access: await accessOf(accountId),
      applicationIdentifier: "Platform",
      rolePrefix: "platform",
      ...(now !== undefined && { now }),
    });
  expect(await banned(ana.accountId)).toBe(false);
  const actor = { actorAccountId: owner, applicationId: platformId };
  const role = await createRole(database, { ...actor, identifier: "platform-ban" });
  if (!role.created) throw new Error(role.reason);
  expect(await banned(ana.accountId)).toBe(false);
  // Given by hand (the Role's identifier in any case).
  await addAccountRole(database, { ...actor, roleIdentifier: "Platform-Ban", accountId: ana.accountId });
  expect(await banned(ana.accountId)).toBe(true);
  expect(await banned(owner)).toBe(false);
  // By an issued Punishment, only while it is in force.
  const rule = await createTestRule(database, {
    applicationId: platformId,
    identifier: "spam",
    punishment: "platform-ban",
  });
  await issueTestPunishment(database, { rule, contactIds: [rui.contactId], endsAt: new Date(10_000) });
  expect(await banned(rui.accountId, 5_000)).toBe(true);
  expect(await banned(rui.accountId, 20_000)).toBe(false);
});

test("no such Application: not banned (the entry decides that one: it is closed)", async () => {
  const { database } = context.server;
  const access = await accessOf(owner);
  expect(
    await readApplicationBan(database, { access, applicationIdentifier: "nothing-here", rolePrefix: "nothing" }),
  ).toBe(false);
});
