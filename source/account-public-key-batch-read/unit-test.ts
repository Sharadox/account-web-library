import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import {
  ACCOUNT_PUBLIC_KEY_BATCH_MAXIMUM,
  readAccountPublicKeysById,
} from "@sharadox/account-web-library/account-public-key-batch-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_SETUP } from "@sharadox/account-web-library/test-account-key";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const setup = TEST_ACCOUNT_SETUP;
const newer = { encryptionPublicKey: "E".repeat(43), signingPublicKey: "S".repeat(43) };

test("reads the current public keys of many accounts by id in one query, leaving out accounts without keys", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  const eva = await createTestAccount(database, "Eva");
  await createAccountKey(database, { accountId: ana.accountId, ...setup });
  await createAccountKey(database, { accountId: bea.accountId, ...setup });
  // Bea's keys were rotated: her newest generation is the current one.
  await database
    .insertInto("account_key")
    .values({
      account_id: bea.accountId,
      generation: 2,
      encryption_public_key: newer.encryptionPublicKey,
      signing_public_key: newer.signingPublicKey,
      private_key_ciphertext: setup.privateKeyCiphertext,
    })
    .execute();
  const query = vi.spyOn(database, "selectFrom");
  const keys = await readAccountPublicKeysById(database, [
    ana.accountId,
    bea.accountId,
    eva.accountId,
    ana.accountId,
    "01a2b5ea-0000-7000-8000-000000000000",
    "not an id",
  ]);
  expect(query).toHaveBeenCalledTimes(1);
  expect(keys).toEqual(
    new Map([
      [
        ana.accountId,
        {
          accountId: ana.accountId,
          generation: 1,
          encryptionPublicKey: setup.encryptionPublicKey,
          signingPublicKey: setup.signingPublicKey,
        },
      ],
      [bea.accountId, { accountId: bea.accountId, generation: 2, ...newer }],
    ]),
  );
});

test("no ids, no query; more than the cap is refused before any query", async () => {
  const { database } = test_.server;
  const query = vi.spyOn(database, "selectFrom");
  expect(await readAccountPublicKeysById(database, [])).toEqual(new Map());
  const many = Array.from(
    { length: ACCOUNT_PUBLIC_KEY_BATCH_MAXIMUM + 1 },
    (_, index) => `01a2b5ea-0000-7000-8000-${String(index).padStart(12, "0")}`,
  );
  await expect(readAccountPublicKeysById(database, many)).rejects.toThrow(RangeError);
  expect(ACCOUNT_PUBLIC_KEY_BATCH_MAXIMUM).toBe(500);
  // The same id many times counts once.
  expect(await readAccountPublicKeysById(database, Array(600).fill(many[0]))).toEqual(new Map());
  expect(query).toHaveBeenCalledTimes(1);
});
