import { afterEach, beforeEach, expect, test } from "vitest";
import { deleteAccount } from "@sharadox/account-web-library/account-deletion";
import { setAvatar } from "@sharadox/account-web-library/avatar-change";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);

test("deletes the Avatar's object and rows, then the account, its Identifier and its Contacts", async () => {
  const owner = await createTestAccount(test_.server.database, "owner");
  await test_.server.database
    .insertInto("application")
    .values({ key: "example", owner_account_id: owner.accountId })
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

test("an Identifier or Contact with a Penalty stays, so deleting the account doesn't escape it", async () => {
  const owner = await createTestAccount(test_.server.database, "owner");
  const application = await test_.server.database
    .insertInto("application")
    .values({ key: "shop", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const ana = await createTestAccount(test_.server.database, "ana");
  const second = await findOrCreateEmailContact(test_.server.database, "second@example.com");
  await linkContact(test_.server.database, { accountId: ana.accountId, contactId: second.contactId });
  const rule = await test_.server.database
    .insertInto("rule")
    .values({ application_id: application.id, key: "spam" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const penalty = await test_.server.database
    .insertInto("penalty")
    .values({ rule_id: rule.id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await test_.server.database
    .insertInto("penalty_identifier")
    .values({ penalty_id: penalty.id, identifier_id: ana.identifierId })
    .execute();
  await test_.server.database
    .insertInto("penalty_contact")
    .values({ penalty_id: penalty.id, contact_id: ana.contactId })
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

test("refuses while the account owns an Application, and for an account that doesn't exist", async () => {
  const owner = await createTestAccount(test_.server.database, "owner");
  await test_.server.database
    .insertInto("application")
    .values({ key: "shop", owner_account_id: owner.accountId })
    .execute();
  expect(await deleteAccount(test_.server, { accountId: owner.accountId })).toEqual({
    deleted: false,
    reason: "application-owner",
  });
  expect(await deleteAccount(test_.server, { accountId: "01900000-0000-7000-8000-000000000000" })).toEqual({
    deleted: false,
    reason: "account",
  });
});
