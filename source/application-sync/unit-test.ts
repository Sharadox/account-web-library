import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { syncApplication } from "@sharadox/account-web-library/application-sync";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestPerson } from "@sharadox/account-web-library/test-person";

let memory: MemoryDatabase<AccountDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

const platform = {
  key: "platform",
  name: "Platform",
  permissions: [
    { key: "platform.job.read", description: "See jobs" },
    { key: "platform.job.create", description: "Create jobs" },
  ],
  roles: [
    { key: "member", name: "Member", permissions: ["platform.job.read"], default: true },
    { key: "manager", name: "Manager", permissions: ["platform.job.read", "platform.job.create"] },
    { key: "banned", name: "Banned", permissions: [], exclusive: true },
  ],
};

const roles = () =>
  memory.database
    .selectFrom("role")
    .innerJoin("application", "application.id", "role.application_id")
    .select(["role.key", "role.name", "role.is_default", "role.exclusive"])
    .where("application.key", "=", "platform")
    .orderBy("role.key")
    .execute();
const permissionsOf = (role: string) =>
  memory.database
    .selectFrom("role_permission")
    .innerJoin("role", "role.id", "role_permission.role_id")
    .innerJoin("permission", "permission.id", "role_permission.permission_id")
    .select("permission.key")
    .where("role.key", "=", role)
    .orderBy("permission.key")
    .execute();

test("declares an application's permissions and roles, the default and exclusive ones included", async () => {
  expect(await syncApplication(memory.database, platform)).toEqual({ synced: true });
  expect(await roles()).toEqual([
    { key: "banned", name: "Banned", is_default: false, exclusive: true },
    { key: "manager", name: "Manager", is_default: false, exclusive: false },
    { key: "member", name: "Member", is_default: true, exclusive: false },
  ]);
  expect(await permissionsOf("manager")).toEqual([{ key: "platform.job.create" }, { key: "platform.job.read" }]);
});

test("syncing again follows the declaration: renamed, changed, removed (unless still granted)", async () => {
  await syncApplication(memory.database, platform);
  const { accountId } = await createTestPerson(memory.database, "ana");
  const banned = await memory.database
    .selectFrom("role")
    .select("id")
    .where("key", "=", "banned")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("role_grant")
    .values({ id: "0198f5a2-7a4c-7000-8000-000000000001", account_id: accountId, role_id: banned.id, source: "ban" })
    .execute();
  await syncApplication(memory.database, {
    ...platform,
    name: "The Platform",
    permissions: [{ key: "platform.job.read", description: "See every job" }],
    roles: [{ key: "member", name: "Members", permissions: ["platform.job.read"], default: true }],
  });
  expect((await roles()).map(({ key, name }) => [key, name])).toEqual([
    ["banned", "Banned"],
    ["member", "Members"],
  ]);
  expect(await permissionsOf("member")).toEqual([{ key: "platform.job.read" }]);
  const application = await memory.database
    .selectFrom("application")
    .select("name")
    .where("key", "=", "platform")
    .executeTakeFirstOrThrow();
  expect(application.name).toBe("The Platform");
  const description = await memory.database.selectFrom("permission").select("description").executeTakeFirstOrThrow();
  expect(description.description).toBe("See every job");
});

test("refuses permissions of another application, roles naming undeclared permissions, and two defaults", async () => {
  expect(
    await syncApplication(memory.database, {
      ...platform,
      permissions: [{ key: "shop.order.read", description: "" }],
      roles: [],
    }),
  ).toEqual({ synced: false, reason: "foreign-permission", detail: "shop.order.read" });
  expect(
    await syncApplication(memory.database, {
      ...platform,
      roles: [{ key: "member", name: "Member", permissions: ["platform.nothing"] }],
    }),
  ).toEqual({ synced: false, reason: "unknown-permission", detail: "platform.nothing" });
  expect(
    await syncApplication(memory.database, {
      ...platform,
      roles: [
        { key: "a", name: "A", permissions: [], default: true },
        { key: "b", name: "B", permissions: [], default: true },
      ],
    }),
  ).toEqual({ synced: false, reason: "defaults", detail: "a, b" });
  expect(await memory.database.selectFrom("application").select("key").where("key", "=", "platform").execute()).toEqual(
    [],
  );
});

const client = {
  redirectAddresses: ["https://platform.example.com/callback"],
  afterLogoutAddresses: ["https://platform.example.com/"],
  backChannelLogoutAddress: "https://platform.example.com/api/logout",
};
const clients = () =>
  memory.database
    .selectFrom("client")
    .innerJoin("application", "application.id", "client.application_id")
    .select(["client.id", "client.key", "client.name", "client.trusted", "client.public_key"])
    .where("application.key", "=", "platform")
    .execute();
const addresses = async () =>
  (
    await memory.database
      .selectFrom("client_address")
      .select(["kind", "value"])
      .orderBy("kind")
      .orderBy("value")
      .execute()
  ).map(({ kind, value }) => `${kind} ${value}`);

test("an application without a client declared can't sign people in", async () => {
  await syncApplication(memory.database, platform);
  expect(await clients()).toEqual([]);
});

test("declares an application's client, trusted, with its exact addresses", async () => {
  expect(await syncApplication(memory.database, { ...platform, client })).toEqual({ synced: true });
  expect(await clients()).toEqual([
    { id: expect.any(String), key: "platform", name: "Platform", trusted: true, public_key: null },
  ]);
  expect(await addresses()).toEqual([
    "after-logout https://platform.example.com/",
    "back-channel-logout https://platform.example.com/api/logout",
    "redirect https://platform.example.com/callback",
  ]);
});

test("syncing again follows the client's addresses, key and name, and keeps its id", async () => {
  await syncApplication(memory.database, { ...platform, client });
  const [before] = await clients();
  const publicKey = { kty: "EC", crv: "P-256", x: "x", y: "y" };
  await syncApplication(memory.database, {
    ...platform,
    name: "The Platform",
    client: { redirectAddresses: ["https://new.example.com/callback"], publicKey },
  });
  expect(await clients()).toEqual([{ ...before, name: "The Platform", public_key: publicKey }]);
  expect(await addresses()).toEqual(["redirect https://new.example.com/callback"]);
});

test("a client no longer declared goes, with its addresses and everyone's grants", async () => {
  await syncApplication(memory.database, { ...platform, client });
  const { accountId } = await createTestPerson(memory.database, "ana");
  const id = (await clients())[0]!.id;
  await memory.database
    .insertInto("client_grant")
    .values({ id: "0198f5a2-7a4c-7000-8000-000000000002", client_id: id, account_id: accountId, scope: ["openid"] })
    .execute();
  await syncApplication(memory.database, platform);
  expect(await clients()).toEqual([]);
  expect(await addresses()).toEqual([]);
  expect(await memory.database.selectFrom("client_grant").select("id").execute()).toEqual([]);
});

test("refuses, and changes nothing, when an address is not an exact secure one", async () => {
  await syncApplication(memory.database, { ...platform, client });
  for (const address of ["http://platform.example.com/callback", "https://platform.example.com/*", "nothing"])
    await expect(
      syncApplication(memory.database, { ...platform, client: { redirectAddresses: [address] } }),
    ).rejects.toMatchObject({ constraint: "client_address_value_check" });
  expect(await addresses()).toContain("redirect https://platform.example.com/callback");
});

test("another program's client can't be taken over by an application with the same key", async () => {
  await memory.database
    .insertInto("client")
    .values({ id: "0198f5a2-7a4c-7000-8000-000000000003", key: "platform", name: "Someone Else" })
    .execute();
  await expect(syncApplication(memory.database, { ...platform, client })).rejects.toMatchObject({ code: "23505" });
  expect(await clients()).toEqual([]);
});
