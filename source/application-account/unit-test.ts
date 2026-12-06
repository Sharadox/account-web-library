import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-creation";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { deleteApplicationAccount, listApplicationAccounts } from "@sharadox/account-web-library/application-account";
import { setAvatar } from "@sharadox/account-web-library/avatar-change";
import { createApplicationCommunication } from "@sharadox/account-web-library/communication";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestImage } from "@sharadox/account-web-library/test-image";
import { createTestRule } from "@sharadox/account-web-library/test-rule";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const png = await createTestImage("png");

/** The server's own Application (`example`, hosting), owned by "owner", and a "shop" Application of the owner's too. */
async function applications() {
  const { server } = test_;
  const owner = await createTestAccount(server.database, "owner");
  const { applicationId: hostingId } = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  const shopId = await createTestApplication(server.database, owner.accountId, "shop");
  const ana = await createTestAccount(server.database, "ana", { applicationIdentifier: "example" });
  return { owner, ana, hostingId, shopId };
}

test("an account's Application Accounts, the hosting one and those it owns marked, made when it uses an Application", async () => {
  const { server } = test_;
  const { owner, ana, hostingId, shopId } = await applications();
  expect(await listApplicationAccounts(server, { accountId: ana.accountId })).toEqual([
    { applicationId: hostingId, identifier: "example", createdAt: expect.any(Date), hosting: true, owned: false },
  ]);
  await createAccess(server.database, { accountId: ana.accountId, applicationId: shopId });
  expect(
    (await listApplicationAccounts(server, { accountId: ana.accountId })).map(({ identifier }) => identifier),
  ).toEqual(["example", "shop"]);
  await createAccess(server.database, { accountId: owner.accountId, applicationId: shopId });
  expect(await listApplicationAccounts(server, { accountId: owner.accountId })).toEqual([
    { applicationId: hostingId, identifier: "example", createdAt: expect.any(Date), hosting: true, owned: true },
    { applicationId: shopId, identifier: "shop", createdAt: expect.any(Date), hosting: false, owned: true },
  ]);
});

test("deleting one takes everything the account has in that Application, never a Punishment; signing in again makes a new one", async () => {
  const { server } = test_;
  const { database } = server;
  const { ana, shopId } = await applications();
  const access = await createAccess(database, { accountId: ana.accountId, applicationId: shopId });
  const group = await database
    .insertInto("authorization_group")
    .values({ application_id: shopId, identifier: "buyers" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("account_authorization_group")
    .values({ account_id: ana.accountId, authorization_group_id: group.id })
    .execute();
  await createApplicationCommunication(database, {
    accountId: ana.accountId,
    applicationId: shopId,
    identifier: "inactivity-warning",
  });
  // An Avatar the shop keeps of Ana (as a server hosted by the shop would store it).
  const shopServer = { ...server, application: { ...server.application, identifier: "shop" } };
  await setAvatar(shopServer, { accountId: ana.accountId, bytes: png, contentType: "image/png" });
  const rule = await createTestRule(database, { applicationId: shopId, identifier: "spam" });
  const punishment = await database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("punishment_contact")
    .values({ punishment_id: punishment.id, contact_id: ana.contactId })
    .execute();
  const [before] = await database
    .selectFrom("application_account")
    .select("id")
    .where("application_id", "=", shopId)
    .execute();

  // Its files first: an object that can't be deleted keeps everything, to try again.
  const remove = server.fileStorage.remove;
  server.fileStorage.remove = async () => undefined;
  expect(await deleteApplicationAccount(server, { accountId: ana.accountId, applicationId: shopId })).toEqual({
    deleted: false,
    reason: "file-storage",
  });
  expect(await readAccess(database, { applicationIdentifier: "shop", token: access.token })).toBeDefined();
  server.fileStorage.remove = remove;
  expect(await deleteApplicationAccount(server, { accountId: ana.accountId, applicationId: shopId })).toEqual({
    deleted: true,
  });
  expect(server.fileStorage.objects.size).toBe(0);
  expect(await database.selectFrom("account_avatar").select("id").execute()).toEqual([]);
  // Its Access ends at once (introspection says inactive), its memberships and bell go; the Punishment stays.
  expect(await readAccess(database, { applicationIdentifier: "shop", token: access.token })).toBeUndefined();
  expect(
    await database
      .selectFrom("account_authorization_group")
      .select("id")
      .where("authorization_group_id", "=", group.id)
      .execute(),
  ).toEqual([]);
  expect(await database.selectFrom("application_communication").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("punishment").select("id").execute()).toEqual([{ id: punishment.id }]);
  expect(
    (await listApplicationAccounts(server, { accountId: ana.accountId })).map(({ identifier }) => identifier),
  ).toEqual(["example"]);
  // Signing in to the shop again makes a fresh one.
  await createAccess(database, { accountId: ana.accountId, applicationId: shopId });
  const [after] = await database
    .selectFrom("application_account")
    .select("id")
    .where("application_id", "=", shopId)
    .execute();
  expect(after!.id).not.toBe(before!.id);
});

test("the hosting Application's goes only with the account; an owner leaves their own Application, keeping it", async () => {
  const { server } = test_;
  const { owner, ana, hostingId, shopId } = await applications();
  expect(await deleteApplicationAccount(server, { accountId: ana.accountId, applicationId: hostingId })).toEqual({
    deleted: false,
    reason: "hosting-application",
  });
  for (const applicationId of [shopId, "junk"])
    expect(await deleteApplicationAccount(server, { accountId: ana.accountId, applicationId })).toEqual({
      deleted: false,
      reason: "application-account",
    });
  await createAccess(server.database, { accountId: owner.accountId, applicationId: shopId });
  expect(await deleteApplicationAccount(server, { accountId: owner.accountId, applicationId: shopId })).toEqual({
    deleted: true,
  });
  expect(
    await server.database
      .selectFrom("application")
      .select("owner_account_id")
      .where("id", "=", shopId)
      .executeTakeFirst(),
  ).toEqual({ owner_account_id: owner.accountId });
});
