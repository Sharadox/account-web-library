import { afterEach, beforeEach, expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import { createApplication } from "@sharadox/account-web-library/application";
import {
  addApplicationAddress,
  listApplicationAddresses,
  removeApplicationAddress,
} from "@sharadox/account-web-library/application-address";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let other: string;
let applicationId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "ana")).accountId;
  other = (await createTestAccount(context.server.database, "bea")).accountId;
  const created = await createApplication(context.server.database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
});
afterEach(() => context.close());

test("the owner adds and removes return addresses; adding one twice keeps one", async () => {
  const { database } = context.server;
  expect(
    await addApplicationAddress(database, {
      actorAccountId: owner,
      applicationId,
      address: "https://shop.example.com/back",
    }),
  ).toEqual({
    added: true,
  });
  await addApplicationAddress(database, {
    actorAccountId: owner,
    applicationId,
    address: "https://shop.example.com/back",
  });
  await addApplicationAddress(database, {
    actorAccountId: owner,
    applicationId,
    address: "http://localhost:3000/back",
  });
  expect((await listApplicationAddresses(database, { applicationId })).items).toEqual([
    "http://localhost:3000/back",
    "https://shop.example.com/back",
  ]);
  expect(await readPagesOfOne((page) => listApplicationAddresses(database, { applicationId, ...page }))).toEqual([
    "http://localhost:3000/back",
    "https://shop.example.com/back",
  ]);
  expect(
    await removeApplicationAddress(database, {
      actorAccountId: owner,
      applicationId,
      address: "http://localhost:3000/back",
    }),
  ).toEqual({
    removed: true,
  });
  expect((await listApplicationAddresses(database, { applicationId })).items).toEqual([
    "https://shop.example.com/back",
  ]);
});

test("refuses anyone but the owner, and addresses that aren't https (or http on localhost) without a fragment", async () => {
  const { database } = context.server;
  expect(
    await addApplicationAddress(database, { actorAccountId: other, applicationId, address: "https://a.example.com" }),
  ).toEqual({
    added: false,
    reason: "owner",
  });
  expect(
    await removeApplicationAddress(database, {
      actorAccountId: other,
      applicationId,
      address: "https://a.example.com",
    }),
  ).toEqual({
    removed: false,
    reason: "owner",
  });
  for (const address of [
    "not an address",
    "http://example.com/back",
    "https://example.com/back#part",
    "https://user:password@example.com/",
    "javascript:alert(1)",
    `https://example.com/${"a".repeat(2000)}`,
  ])
    expect(await addApplicationAddress(database, { actorAccountId: owner, applicationId, address })).toEqual({
      added: false,
      reason: "address-invalid",
    });
  expect(
    (await addApplicationAddress(database, { actorAccountId: owner, applicationId, address: "http://127.0.0.1/a" }))
      .added,
  ).toBe(true);
});
