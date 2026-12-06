import { afterEach, beforeEach, expect, test } from "vitest";
import { deleteAccount } from "@sharadox/account-web-library/account-deletion";
import { setAvatar } from "@sharadox/account-web-library/avatar-change";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestFile } from "@sharadox/account-web-library/test-file";
import { createTestImage } from "@sharadox/account-web-library/test-image";
import { createTestRule } from "@sharadox/account-web-library/test-rule";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const png = await createTestImage("png");

test("deletes the Avatar's object and rows, then the account, its Identifier and its Contacts", async () => {
  const owner = await createTestAccount(test_.server.database, "owner");
  await test_.server.database
    .insertInto("application")
    .values({ identifier: "example", owner_account_id: owner.accountId })
    .execute();
  const ana = await createTestAccount(test_.server.database, "ana");
  await setAvatar(test_.server, { accountId: ana.accountId, bytes: png, contentType: "image/png" });
  expect(await deleteAccount(test_.server, { accountId: ana.accountId })).toEqual({ deleted: true });
  expect(test_.server.fileStorage.objects.size).toBe(0);
  expect(await test_.server.database.selectFrom("file").select("id").execute()).toEqual([]);
  expect(await test_.server.database.selectFrom("account").select("name").execute()).toEqual([{ name: "owner" }]);
  expect(await test_.server.database.selectFrom("identifier").select("value").execute()).toEqual([{ value: "owner" }]);
  expect(await test_.server.database.selectFrom("email").select("address").execute()).toEqual([
    { address: "owner@example.com" },
  ]);
});

test("an Identifier or Contact with a Punishment stays, so deleting the account doesn't escape it", async () => {
  const owner = await createTestAccount(test_.server.database, "owner");
  const application = await test_.server.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const ana = await createTestAccount(test_.server.database, "ana");
  const second = await findOrCreateEmailContact(test_.server.database, "second@example.com");
  await linkContact(test_.server.database, { accountId: ana.accountId, contactId: second.contactId });
  const rule = await createTestRule(test_.server.database, {
    applicationId: application.id,
    identifier: "spam",
    type: "warning",
  });
  const punishment = await test_.server.database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await test_.server.database
    .insertInto("punishment_identifier")
    .values({ punishment_id: punishment.id, identifier_id: ana.identifierId })
    .execute();
  await test_.server.database
    .insertInto("punishment_contact")
    .values({ punishment_id: punishment.id, contact_id: ana.contactId })
    .execute();
  expect(await deleteAccount(test_.server, { accountId: ana.accountId })).toEqual({ deleted: true });
  expect(await test_.server.database.selectFrom("identifier").select("value").orderBy("value").execute()).toEqual([
    { value: "ana" },
    { value: "owner" },
  ]);
  expect(await test_.server.database.selectFrom("email").select("address").orderBy("address").execute()).toEqual([
    { address: "ana@example.com" },
    { address: "owner@example.com" },
  ]);
});

test("deletes every Application it owns with everything in them, their files' objects first", async () => {
  const { server } = test_;
  const owner = await createTestAccount(server.database, "owner");
  const shop = await server.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  await server.database
    .insertInto("application")
    .values({ identifier: "blog", owner_account_id: owner.accountId })
    .execute();
  const ana = await createTestAccount(server.database, "ana");
  const bea = await createTestAccount(server.database, "bea");
  await createTestFile(server, { applicationId: shop.id, accountId: ana.accountId });
  await createTestFile(server, { applicationId: shop.id, branch: "x.development" });
  const rule = await createTestRule(server.database, { applicationId: shop.id, identifier: "spam", type: "warning" });
  const punishment = await server.database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await server.database
    .insertInto("punishment_identifier")
    .values({ punishment_id: punishment.id, identifier_id: bea.identifierId })
    .execute();
  const example = await server.database
    .insertInto("application")
    .values({ identifier: "example", owner_account_id: bea.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const kept = await createTestFile(server, { applicationId: example.id, accountId: bea.accountId });
  await setAvatar(server, { accountId: owner.accountId, bytes: png, contentType: "image/png" });
  expect(await deleteAccount(server, { accountId: owner.accountId })).toEqual({ deleted: true });
  expect([...server.fileStorage.objects.keys()]).toEqual([kept.key]);
  expect(await server.database.selectFrom("file").select("id").execute()).toEqual([{ id: kept.fileId }]);
  expect(await server.database.selectFrom("application").select("identifier").execute()).toEqual([
    { identifier: "example" },
  ]);
  expect(await server.database.selectFrom("punishment").select("id").execute()).toEqual([]);
  expect(await server.database.selectFrom("account").select("name").orderBy("name").execute()).toEqual([
    { name: "ana" },
    { name: "bea" },
  ]);
});

test("stops when an object can't be deleted, keeping the account", async () => {
  const { server } = test_;
  const owner = await createTestAccount(server.database, "owner");
  const shop = await server.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  await createTestFile(server, { applicationId: shop.id });
  server.fileStorage.remove = async () => undefined;
  expect(await deleteAccount(server, { accountId: owner.accountId })).toEqual({
    deleted: false,
    reason: "file-storage",
  });
  await server.database.deleteFrom("file").execute();
  const example = await server.database
    .insertInto("application")
    .values({ identifier: "example", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const ana = await createTestAccount(server.database, "ana");
  await createTestFile(server, { applicationId: example.id, accountId: ana.accountId });
  expect(await deleteAccount(server, { accountId: ana.accountId })).toEqual({
    deleted: false,
    reason: "file-storage",
  });
  expect(await server.database.selectFrom("account").select("name").orderBy("name").execute()).toEqual([
    { name: "ana" },
    { name: "owner" },
  ]);
});

test("refuses an account that doesn't exist", async () => {
  expect(await deleteAccount(test_.server, { accountId: "01900000-0000-7000-8000-000000000000" })).toEqual({
    deleted: false,
    reason: "account",
  });
});
