import { afterEach, beforeEach, expect, test } from "vitest";
import { prepareAccountSystem } from "@sharadox/account-web-library/account-prepare";
import { createApplication } from "@sharadox/account-web-library/application";
import { listRules } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const owner = { name: "Ana", identifier: "ana", email: "ana@example.com" };
const previewAccounts = [{ name: "Bea", identifier: "bea", email: "bea@example.com" }];
const identifiers = async () =>
  (await context.server.database.selectFrom("identifier").select("value").orderBy("value").execute()).map(
    ({ value }) => value,
  );

test("without an owner it only brings the tables up to date", async () => {
  expect(await prepareAccountSystem(context.server, { owner: null, rules: [], previewAccounts })).toBeNull();
  expect(await identifiers()).toEqual([]);
});

test("the owner's account, the Application and its public Rules, the same however often it runs", async () => {
  const first = await prepareAccountSystem(context.server, {
    owner,
    rules: [
      { identifier: "spam", punishments: [{ identifier: "ban", seconds: 60 }] },
      { identifier: "rudeness", punishments: [] },
    ],
  });
  expect(first).toEqual({ ownerAccountId: expect.any(String), applicationId: expect.any(String) });
  const again = await prepareAccountSystem(context.server, {
    owner,
    rules: [{ identifier: "spam", punishments: [{ identifier: "ban", seconds: null }] }],
  });
  expect(again).toEqual(first);
  expect(await identifiers()).toEqual(["ana"]);
  expect(await listRules(context.server.database, { applicationId: first!.applicationId })).toEqual([
    { id: expect.any(String), identifier: "spam", punishments: [{ identifier: "ban", seconds: null }] },
  ]);
});

test("test accounts for previews only on development branches; production gets only the owner", async () => {
  await prepareAccountSystem(context.server, { owner, rules: [], previewAccounts });
  expect(await identifiers()).toEqual(["ana", "bea"]);
  await prepareAccountSystem(context.server, { owner, rules: [], previewAccounts });
  expect(await identifiers()).toEqual(["ana", "bea"]);
  const production = await createTestServer();
  const server = { ...production.server, application: { identifier: "example", branch: "index" } };
  await prepareAccountSystem(server, { owner, rules: [], previewAccounts });
  expect(await production.server.database.selectFrom("identifier").select("value").execute()).toEqual([
    { value: "ana" },
  ]);
  await production.close();
});

test("anything that can't be set up throws", async () => {
  await expect(
    prepareAccountSystem(context.server, { owner: { ...owner, identifier: "-" }, rules: [] }),
  ).rejects.toThrow("the owner's account can't be made");
  await expect(
    prepareAccountSystem(context.server, {
      owner,
      rules: [],
      previewAccounts: [{ name: "", identifier: "zed", email: "zed@example.com" }],
    }),
  ).rejects.toThrow('the preview account "zed" can\'t be made');
  await expect(
    prepareAccountSystem(context.server, { owner, rules: [{ identifier: " spam", punishments: [] }] }),
  ).rejects.toThrow('the Rule " spam" can\'t be defined');
});

test("refuses an Application owned by another account", async () => {
  const bea = await createTestAccount(context.server.database, "bea");
  await createApplication(context.server.database, { ownerAccountId: bea.accountId, identifier: "example" });
  await expect(prepareAccountSystem(context.server, { owner, rules: [] })).rejects.toThrow(
    'the Application "example" has another owner',
  );
});
