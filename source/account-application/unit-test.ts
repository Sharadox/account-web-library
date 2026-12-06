import { afterEach, beforeEach, expect, test } from "vitest";
import {
  ACCOUNT_ACTIONS,
  BANNED_ACCOUNT_ACTIONS,
  setUpAccountApplication,
} from "@sharadox/account-web-library/account-application";
import { listActions } from "@sharadox/account-web-library/action";
import { listApplicationAuthorizationGroups } from "@sharadox/account-web-library/authorization-group";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("the account system's own Actions, those requiring Authentication, and those a banned account keeps", () => {
  const keys = ACCOUNT_ACTIONS.map(({ key }) => key);
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of BANNED_ACCOUNT_ACTIONS) expect(keys).toContain(key);
  expect(ACCOUNT_ACTIONS.find(({ key }) => key === "account-deletion")?.requiresAuthentication).toBe(true);
  expect(ACCOUNT_ACTIONS.find(({ key }) => key === "sign-out")?.requiresAuthentication).toBe(false);
});

test("sets up the server's Application once: its Actions, all granted to its Index group, every account in it", async () => {
  const { server } = context;
  const owner = await createTestAccount(server.database, "owner");
  await createTestAccount(server.database, "ana");
  const first = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  const second = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  expect(second).toEqual(first);
  const application = await server.database.selectFrom("application").selectAll().executeTakeFirstOrThrow();
  expect(application).toMatchObject({ id: first.applicationId, key: "example", owner_account_id: owner.accountId });
  const actions = await listActions(server.database, { applicationId: first.applicationId });
  expect(actions.map(({ key, requiresAuthentication }) => ({ key, requiresAuthentication }))).toEqual(
    [...ACCOUNT_ACTIONS].sort((a, b) => a.key.localeCompare(b.key)),
  );
  const [index] = await listApplicationAuthorizationGroups(server.database, { applicationId: first.applicationId });
  expect(index).toMatchObject({ key: "index", memberCount: 2 });
  expect(index!.actionKeys).toHaveLength(ACCOUNT_ACTIONS.length);
  // An account made later joins through createAccount's applicationKey.
  await createTestAccount(server.database, "bea", { applicationKey: "example" });
  const [after] = await listApplicationAuthorizationGroups(server.database, { applicationId: first.applicationId });
  expect(after!.memberCount).toBe(3);
});
