import { afterEach, beforeEach, expect, test } from "vitest";
import {
  ACCOUNT_ACTIONS,
  BANNED_ACCOUNT_ACTIONS,
  REPLACED_ACCOUNT_ACTIONS,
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

test("every Action is single: each Action it replaced has successors with its own requirement", () => {
  const required = new Map(
    ACCOUNT_ACTIONS.map(({ identifier, requiresAuthentication }) => [identifier, requiresAuthentication]),
  );
  const before: Record<string, boolean> = {
    "account-read": false,
    "authentication-method-change": true,
    "access-deletion": false,
    "notification-management": false,
    "communication-management": false,
    "avatar-change": false,
    "application-management": true,
  };
  expect(Object.keys(REPLACED_ACCOUNT_ACTIONS).sort()).toEqual(Object.keys(before).sort());
  for (const [old, successors] of Object.entries(REPLACED_ACCOUNT_ACTIONS))
    for (const successor of successors)
      expect([old, successor, required.get(successor)]).toEqual([old, successor, before[old]]);
  // None of the old shared ones is left but those that stay one operation's.
  for (const gone of [
    "authentication-method-change",
    "notification-management",
    "communication-management",
    "application-management",
  ])
    expect(required.has(gone)).toBe(false);
  expect(REPLACED_ACCOUNT_ACTIONS["account-read"]).toHaveLength(16);
  expect(REPLACED_ACCOUNT_ACTIONS["application-management"]).toHaveLength(20);
  expect(required.get("application-account-deletion")).toBe(true);
});

test("on a database made with the shared Actions, each one's grants and Accesses go to its successors, once", async () => {
  const { server } = context;
  const { database } = server;
  const owner = await createTestAccount(database, "owner");
  // The Application as an older version set it up: the shared Actions, a group and an Access limited to some.
  const application = await database
    .insertInto("application")
    .values({ identifier: "example", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const old = await database
    .insertInto("action")
    .values(
      ["account-read", "application-management", "sign-out"].map((identifier) => ({
        application_id: application.id,
        identifier,
      })),
    )
    .returning(["id", "identifier"])
    .execute();
  const id = (identifier: string) => old.find((action) => action.identifier === identifier)!.id;
  const staff = await database
    .insertInto("authorization_group")
    .values({ application_id: application.id, identifier: "staff" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("authorization_group_action")
    .values({ authorization_group_id: staff.id, action_id: id("application-management") })
    .execute();
  const access = await database
    .insertInto("access")
    .values({ account_id: owner.accountId, application_id: application.id, token_hash: "h" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("access_action")
    .values([
      { access_id: access.id, action_id: id("account-read") },
      { access_id: access.id, action_id: id("sign-out") },
    ])
    .execute();
  await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  const identifiers = (rows: { identifier: string }[]) => rows.map(({ identifier }) => identifier).sort();
  const granted = await database
    .selectFrom("authorization_group_action")
    .innerJoin("action", "action.id", "authorization_group_action.action_id")
    .select("action.identifier")
    .where("authorization_group_id", "=", staff.id)
    .execute();
  expect(identifiers(granted)).toEqual([...REPLACED_ACCOUNT_ACTIONS["application-management"]!].sort());
  const allowed = async () =>
    identifiers(
      await database
        .selectFrom("access_action")
        .innerJoin("action", "action.id", "access_action.action_id")
        .select("action.identifier")
        .where("access_id", "=", access.id)
        .execute(),
    );
  expect(await allowed()).toEqual([...REPLACED_ACCOUNT_ACTIONS["account-read"]!, "sign-out"].sort());
  // The shared Action is gone; one that stays an operation's keeps its row.
  const actions = identifiers(await database.selectFrom("action").select("identifier").execute());
  expect(actions).not.toContain("application-management");
  expect(actions).toContain("account-read");
  // Once: taking an Action away from the Access isn't undone by the next start.
  await database
    .deleteFrom("access_action")
    .where("access_id", "=", access.id)
    .where("action_id", "in", database.selectFrom("action").select("id").where("identifier", "=", "access-list"))
    .execute();
  await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  expect(await allowed()).not.toContain("access-list");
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
  server.application = { ...server.application, languages: ["pt"] };
  const { applicationId } = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  expect(await listApplicationLanguages(server.database, { applicationId })).toEqual(["en", "pt"]);
  server.application = { ...server.application, languages: ["Portuguese"] };
  await expect(setUpAccountApplication(server, { ownerAccountId: owner.accountId })).rejects.toThrow(
    `the Application "example" declares a language that isn't BCP 47`,
  );
});
