import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { startActionAuthentication, startAuthentication } from "@sharadox/account-web-library/authentication-start";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const solve = () => createTestSolution(test_.server);

test("by Email: one method, the Email itself, the same whether or not an account has it", async () => {
  await createTestAccount(test_.server.database, "ana");
  const known = await startAuthentication(test_.server, {
    solution: await solve(),
    identification: { type: "email", address: " Ana@Example.com " },
  });
  const unknown = await startAuthentication(test_.server, {
    solution: await solve(),
    identification: { type: "email", address: "zed@example.com" },
  });
  if (known.status !== "started" || unknown.status !== "started") throw new Error("refused");
  for (const [view, address] of [
    [known.view, "ana@example.com"],
    [unknown.view, "zed@example.com"],
  ] as const) {
    expect(view).toEqual({
      ticket: expect.any(String),
      step: "methods",
      rule: "all",
      methods: [
        {
          reference: expect.stringMatching(/^[\w-]{22}$/),
          type: "email",
          hint: address,
          required: true,
          proven: false,
        },
      ],
    });
  }
  expect(test_.codes).toEqual([]);
  expect(
    await startAuthentication(test_.server, {
      solution: await solve(),
      identification: { type: "email", address: "nope" },
    }),
  ).toEqual({
    status: "refused",
    reason: "address",
  });
});

test("by Identifier: the account's methods, hinted; an unknown Identifier looks like a known one", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const second = await findOrCreateEmailContact(test_.server.database, keyring, "second@gmail.com");
  await linkContact(test_.server.database, { accountId: ana.accountId, contactId: second.contactId });
  const known = await startAuthentication(test_.server, {
    solution: await solve(),
    identification: { type: "identifier", value: "ANA" },
  });
  if (known.status !== "started") throw new Error(known.reason);
  expect(known.view.rule).toBe("any");
  expect(known.view.methods.map(({ hint, required }) => [hint, required])).toEqual([
    ["a•••@e•••.com", false],
    ["s•••@g•••.com", false],
  ]);
  const unknown = await startAuthentication(test_.server, {
    solution: await solve(),
    identification: { type: "identifier", value: "nobody" },
  });
  const again = await startAuthentication(test_.server, {
    solution: await solve(),
    identification: { type: "identifier", value: "Nobody" },
  });
  if (unknown.status !== "started" || again.status !== "started") throw new Error("refused");
  expect(unknown.view).toEqual({
    ticket: expect.any(String),
    step: "methods",
    rule: "any",
    methods: [
      {
        reference: expect.stringMatching(/^[\w-]{22}$/),
        type: "email",
        hint: expect.stringMatching(/^[a-z]•••@[a-z]•••\.[a-z]+$/),
        required: false,
        proven: false,
      },
    ],
  });
  expect(again.view.methods[0]!.hint).toBe(unknown.view.methods[0]!.hint);
  expect(
    await startAuthentication(test_.server, {
      solution: await solve(),
      identification: { type: "identifier", value: "-" },
    }),
  ).toEqual({
    status: "refused",
    reason: "identifier",
  });
});

test("Required methods are the ones listed, all to prove", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const second = await findOrCreateEmailContact(test_.server.database, keyring, "second@example.com");
  await linkContact(test_.server.database, { accountId: ana.accountId, contactId: second.contactId, required: true });
  const started = await startAuthentication(test_.server, {
    solution: await solve(),
    identification: { type: "identifier", value: "ana" },
  });
  if (started.status !== "started") throw new Error(started.reason);
  expect(started.view.rule).toBe("all");
  expect(started.view.methods.map(({ hint }) => hint)).toEqual(["s•••@e•••.com"]);
});

test("for an Action when signed in: the Required methods, or all to pick one, shown in full", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const { token } = await createAccess(test_.server.database, {
    type: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(test_.server.database, ana.accountId),
  });
  const access = (await readAccess(test_.server.database, { applicationIdentifier: "example", token }))!;
  const started = await startActionAuthentication(test_.server, { access, solution: await solve() });
  if (started.status !== "started") throw new Error(started.reason);
  expect(started.view).toMatchObject({
    step: "methods",
    rule: "any",
    methods: [{ type: "email", hint: "ana@example.com", required: false }],
  });
});

test("every start, Sign In or an Action's, refuses a missing, invalid or reused proof of work", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const { token } = await createAccess(test_.server.database, {
    type: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(test_.server.database, ana.accountId),
  });
  const access = (await readAccess(test_.server.database, { applicationIdentifier: "example", token }))!;
  const solution = await solve();
  const identification = { type: "identifier", value: "ana" } as const;
  expect((await startAuthentication(test_.server, { identification, solution })).status).toBe("started");
  for (const proof of [solution, undefined, { ...solution, nonce: "x" }]) {
    expect(await startAuthentication(test_.server, { identification, solution: proof as never })).toEqual({
      status: "refused",
      reason: "proof",
    });
    expect(
      await startAuthentication(test_.server, {
        identification: { type: "identifier", value: "nobody" },
        solution: proof as never,
      }),
    ).toEqual({ status: "refused", reason: "proof" });
    expect(await startActionAuthentication(test_.server, { access, solution: proof as never })).toEqual({
      status: "refused",
      reason: "proof",
    });
  }
});
