import { afterEach, beforeEach, expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { deleteApplicationAccount, listApplicationAccounts } from "@sharadox/account-web-library/application-account";
import { setAvatar } from "@sharadox/account-web-library/avatar-set";
import { createApplicationCommunication } from "@sharadox/account-web-library/communication";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestImage } from "@sharadox/account-web-library/test-image";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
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
  expect((await listApplicationAccounts(server, { accountId: ana.accountId })).items).toEqual([
    { applicationId: hostingId, identifier: "example", createdAt: expect.any(Date), hosting: true, owned: false },
  ]);
  await createAccess(server.database, { type: "application", accountId: ana.accountId, applicationId: shopId });
  expect(
    (await listApplicationAccounts(server, { accountId: ana.accountId })).items.map(({ identifier }) => identifier),
  ).toEqual(["example", "shop"]);
  await createAccess(server.database, { type: "application", accountId: owner.accountId, applicationId: shopId });
  expect((await listApplicationAccounts(server, { accountId: owner.accountId })).items).toEqual([
    { applicationId: hostingId, identifier: "example", createdAt: expect.any(Date), hosting: true, owned: true },
    { applicationId: shopId, identifier: "shop", createdAt: expect.any(Date), hosting: false, owned: true },
  ]);
  expect(
    await readPagesOfOne((page) => listApplicationAccounts(server, { accountId: owner.accountId, ...page })),
  ).toEqual((await listApplicationAccounts(server, { accountId: owner.accountId })).items);
});

test("deleting one takes everything the account has in that Application, never a Punishment; signing in again makes a new one", async () => {
  const { server } = test_;
  const { database } = server;
  const { ana, shopId } = await applications();
  const access = await createAccess(database, { type: "application", accountId: ana.accountId, applicationId: shopId });
  const role = await database
    .insertInto("role")
    .values({ application_id: shopId, identifier: "buyers" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database.insertInto("account_role").values({ account_id: ana.accountId, role_id: role.id }).execute();
  await createApplicationCommunication(database, {
    accountId: ana.accountId,
    applicationId: shopId,
    identifier: "inactivity-warning",
  });
  // An Avatar the shop keeps of Ana (as a server hosted by the shop would store it).
  const shopServer = { ...server, application: { ...server.application, identifier: "shop" } };
  await setAvatar(shopServer, { accountId: ana.accountId, bytes: png, contentType: "image/png" });
  const rule = await createTestRule(database, { applicationId: shopId, identifier: "spam" });
  const issuedPunishmentId = await issueTestPunishment(database, { rule, contactIds: [ana.contactId] });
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
  // Its Access ends at once (introspection says inactive), its Roles and bell go; the issued Punishment stays.
  expect(await readAccess(database, { applicationIdentifier: "shop", token: access.token })).toBeUndefined();
  expect(await database.selectFrom("account_role").select("id").where("role_id", "=", role.id).execute()).toEqual([]);
  expect(await database.selectFrom("application_communication").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("issued_punishment").select("id").execute()).toEqual([{ id: issuedPunishmentId }]);
  expect(
    (await listApplicationAccounts(server, { accountId: ana.accountId })).items.map(({ identifier }) => identifier),
  ).toEqual(["example"]);
  // Signing in to the shop again makes a fresh one.
  await createAccess(database, { type: "application", accountId: ana.accountId, applicationId: shopId });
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
  await createAccess(server.database, { type: "application", accountId: owner.accountId, applicationId: shopId });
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
