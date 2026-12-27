import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { setAccessType } from "@sharadox/account-web-library/access-type-set";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { readAccessKey, setAccessKey } from "@sharadox/account-web-library/access-key-set";
import { TEST_ACCOUNT_KEY } from "@sharadox/account-web-library/test-account-key";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

const rows = async () => ({
  human: await memory.database.selectFrom("access_human").select("access_id").execute(),
  artificialIntelligence: await memory.database
    .selectFrom("access_artificial_intelligence")
    .select("access_id")
    .execute(),
  application: await memory.database.selectFrom("access_application").select("access_id").execute(),
});

test("any Access, a sign-in's too, switches to any type: its row moves to that type's table", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId, "shop");
  const { accessId, token } = await createAccess(memory.database, {
    type: "human",
    accountId: ana.accountId,
    applicationId,
  });
  const read = async () => (await readAccess(memory.database, { token, applicationIdentifier: "shop" }))!.type;
  expect(
    await setAccessType(memory.database, { accountId: ana.accountId, accessId, type: "artificial-intelligence" }),
  ).toEqual({
    set: true,
  });
  expect(await read()).toBe("artificial-intelligence");
  expect(await rows()).toEqual({ human: [], artificialIntelligence: [{ access_id: accessId }], application: [] });
  expect(await setAccessType(memory.database, { accountId: ana.accountId, accessId, type: "application" })).toEqual({
    set: true,
  });
  expect(await read()).toBe("application");
  // The same type again changes nothing.
  const before = await memory.database.selectFrom("access_application").selectAll().execute();
  expect(await setAccessType(memory.database, { accountId: ana.accountId, accessId, type: "application" })).toEqual({
    set: true,
  });
  expect(await memory.database.selectFrom("access_application").selectAll().execute()).toEqual(before);
  expect(await setAccessType(memory.database, { accountId: ana.accountId, accessId, type: "human" })).toEqual({
    set: true,
  });
  expect(await rows()).toEqual({ human: [{ access_id: accessId }], artificialIntelligence: [], application: [] });
});

test("only the account's own Access, and only a type there is", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const { accessId } = await createAccess(memory.database, { type: "human", accountId: ana.accountId, applicationId });
  expect(await setAccessType(memory.database, { accountId: bea.accountId, accessId, type: "application" })).toEqual({
    set: false,
    reason: "access",
  });
  expect(
    await setAccessType(memory.database, { accountId: ana.accountId, accessId, type: "robot" as "human" }),
  ).toEqual({ set: false, reason: "access-type" });
  expect(await rows()).toEqual({ human: [{ access_id: accessId }], artificialIntelligence: [], application: [] });
});

test("the database keeps exactly one type per Access: zero or two at commit are refused", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const { accessId } = await createAccess(memory.database, { type: "human", accountId: ana.accountId, applicationId });
  await expect(memory.database.deleteFrom("access_human").where("access_id", "=", accessId).execute()).rejects.toThrow(
    "access has 0 type rows (exactly-one)",
  );
  await expect(
    memory.database.insertInto("access_application").values({ access_id: accessId }).execute(),
  ).rejects.toThrow("access has 2 type rows (exactly-one)");
  await expect(
    memory.database
      .insertInto("access")
      .values({ account_id: ana.accountId, application_id: applicationId, token_hash: "x" })
      .execute(),
  ).rejects.toThrow("access has 0 type rows (exactly-one)");
  expect(await rows()).toEqual({ human: [{ access_id: accessId }], artificialIntelligence: [], application: [] });
});

test("an artificial-intelligence Access that becomes another type loses its public keys; staying keeps them", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId, "shop");
  const { accessId } = await createAccess(memory.database, {
    type: "artificial-intelligence",
    accountId: ana.accountId,
    applicationId,
  });
  const { encryptionPublicKey, signingPublicKey } = TEST_ACCOUNT_KEY;
  await setAccessKey(memory.database, { accessId, encryptionPublicKey, signingPublicKey });
  const key = () => readAccessKey(memory.database, { accountId: ana.accountId, accessId });
  await setAccessType(memory.database, { accountId: ana.accountId, accessId, type: "artificial-intelligence" });
  expect(await key()).toEqual({ encryptionPublicKey, signingPublicKey });
  expect(await setAccessType(memory.database, { accountId: ana.accountId, accessId, type: "human" })).toEqual({
    set: true,
  });
  expect(await key()).toBeUndefined();
  expect(await memory.database.selectFrom("access_key").select("id").execute()).toEqual([]);
});
