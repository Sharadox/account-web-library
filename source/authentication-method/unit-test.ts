import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { listAuthenticationMethods } from "@sharadox/account-web-library/authentication-method";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("lists an account's Emails and Authenticator Applications, oldest first", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const second = await findOrCreateEmailContact(memory.database, keyring, "second@example.com");
  await linkContact(memory.database, { accountId: ana.accountId, contactId: second.contactId, required: true });
  const device = await memory.database.transaction().execute(async (transaction) => {
    const method = await transaction
      .insertInto("authentication_method")
      .values({ account_id: ana.accountId, created_at: new Date(Date.now() + 60_000) })
      .returning(["id", "created_at"])
      .executeTakeFirstOrThrow();
    const part = await transaction
      .insertInto("device_authentication_method")
      .values({ authentication_method_id: method.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("authenticator_application")
      .values({ device_authentication_method_id: part.id, secret_ciphertext: "v1.a.b" })
      .execute();
    return method;
  });
  const methods = (await listAuthenticationMethods(memory.database, { keyring, accountId: ana.accountId })).items;
  expect(methods).toEqual([
    {
      id: ana.authenticationMethodId,
      type: "email",
      contactId: ana.contactId,
      address: "ana@example.com",
      required: false,
      createdAt: expect.any(Date),
    },
    {
      id: expect.any(String),
      type: "email",
      contactId: second.contactId,
      address: "second@example.com",
      required: true,
      createdAt: expect.any(Date),
    },
    { id: device.id, type: "authenticator-application", required: false, createdAt: device.created_at },
  ]);
  expect(
    await readPagesOfOne((page) =>
      listAuthenticationMethods(memory.database, { keyring, accountId: ana.accountId, ...page }),
    ),
  ).toEqual(methods);
  expect(
    (await listAuthenticationMethods(memory.database, { keyring, accountId: ana.accountId, type: "email" })).items.map(
      ({ id }) => id,
    ),
  ).toEqual([methods[0]!.id, methods[1]!.id]);
  expect(
    (
      await listAuthenticationMethods(memory.database, {
        keyring,
        accountId: ana.accountId,
        type: "authenticator-application",
      })
    ).items,
  ).toEqual([methods[2]]);
});

test("lists passkeys as their own type, with whether they give PRF, and only Authenticator Applications as those", async () => {
  const test_ = await createTestServer();
  try {
    const { database } = test_.server;
    const ana = await createTestAccount(database, "ana");
    const withPrf = await registerTestPasskey(test_.server, ana.accountId);
    const withoutPrf = await registerTestPasskey(test_.server, ana.accountId, { prf: false });
    const methods = (await listAuthenticationMethods(database, { keyring, accountId: ana.accountId })).items;
    expect(methods.slice(1)).toEqual([
      {
        id: withPrf.authenticationMethodId,
        type: "passkey",
        passkeyId: withPrf.passkeyId,
        prf: true,
        required: false,
        createdAt: expect.any(Date),
      },
      {
        id: withoutPrf.authenticationMethodId,
        type: "passkey",
        passkeyId: withoutPrf.passkeyId,
        prf: false,
        required: false,
        createdAt: expect.any(Date),
      },
    ]);
    expect(
      (await listAuthenticationMethods(database, { keyring, accountId: ana.accountId, type: "passkey" })).items,
    ).toEqual(methods.slice(1));
    expect(
      (
        await listAuthenticationMethods(database, {
          keyring,
          accountId: ana.accountId,
          type: "authenticator-application",
        })
      ).items,
    ).toEqual([]);
  } finally {
    await test_.close();
  }
});
