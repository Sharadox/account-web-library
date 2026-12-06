import { afterEach, beforeEach, expect, test } from "vitest";
import {
  ACCOUNT_ACTIONS,
  BANNED_ACCOUNT_ACTIONS,
  serverApplicationId,
  setUpAccountApplication,
} from "@sharadox/account-web-library/account-application";
import { listActions } from "@sharadox/account-web-library/action";
import { listApplicationLanguages } from "@sharadox/account-web-library/application-language";
import { listApplicationAuthorizationGroups } from "@sharadox/account-web-library/authorization-group";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("the account system's own Actions, those requiring Authentication, and those a banned account keeps", () => {
  const keys = ACCOUNT_ACTIONS.map(({ identifier }) => identifier);
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of BANNED_ACCOUNT_ACTIONS) expect(keys).toContain(key);
  expect(ACCOUNT_ACTIONS.find(({ identifier }) => identifier === "account-deletion")?.requiresAuthentication).toBe(
    true,
  );
  expect(ACCOUNT_ACTIONS.find(({ identifier }) => identifier === "sign-out")?.requiresAuthentication).toBe(false);
  expect(
    ACCOUNT_ACTIONS.find(({ identifier }) => identifier === "account-language-change")?.requiresAuthentication,
  ).toBe(false);
});

test("sets up the server's Application once: its Actions, all granted to its Index group, every account in it", async () => {
  const { server } = context;
  const owner = await createTestAccount(server.database, "owner");
  await createTestAccount(server.database, "ana");
  const first = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  const second = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  expect(second).toEqual(first);
  const application = await server.database.selectFrom("application").selectAll().executeTakeFirstOrThrow();
  expect(application).toMatchObject({
    id: first.applicationId,
    identifier: "example",
    owner_account_id: owner.accountId,
  });
  const actions = await listActions(server.database, { applicationId: first.applicationId });
  expect(actions.map(({ identifier, requiresAuthentication }) => ({ identifier, requiresAuthentication }))).toEqual(
    [...ACCOUNT_ACTIONS].sort((a, b) => a.identifier.localeCompare(b.identifier)),
  );
  const [index] = await listApplicationAuthorizationGroups(server.database, { applicationId: first.applicationId });
  expect(index).toMatchObject({ identifier: "index", memberCount: 2 });
  expect(index!.actionIdentifiers).toHaveLength(ACCOUNT_ACTIONS.length);
  // An account made later joins through createAccount's applicationIdentifier.
  await createTestAccount(server.database, "bea", { applicationIdentifier: "example" });
  const [after] = await listApplicationAuthorizationGroups(server.database, { applicationId: first.applicationId });
  expect(after!.memberCount).toBe(3);
});

test("the server's Application id, once set up; before, an error says what to do", async () => {
  const { server } = context;
  await expect(serverApplicationId(server)).rejects.toThrow("run setUpAccountApplication");
  const owner = await createTestAccount(server.database, "owner");
  const { applicationId } = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  expect(await serverApplicationId({ ...server, application: { ...server.application, identifier: "EXAMPLE" } })).toBe(
    applicationId,
  );
});

test("stores the languages the server's Application speaks, and refuses one that isn't BCP 47", async () => {
  const { server } = context;
  const owner = await createTestAccount(server.database, "owner");
  server.application = { ...server.application, languages: ["pt-PT"] };
  const { applicationId } = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  expect(await listApplicationLanguages(server.database, { applicationId })).toEqual(["en", "pt-PT"]);
  server.application = { ...server.application, languages: ["Portuguese"] };
  await expect(setUpAccountApplication(server, { ownerAccountId: owner.accountId })).rejects.toThrow(
    `the Application "example" declares a language that isn't BCP 47`,
  );
});
