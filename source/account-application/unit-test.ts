import { afterEach, beforeEach, expect, test } from "vitest";
import {
  ACCOUNT_ACTIONS,
  BAN_EXCEPTIONS,
  OBSOLETE_ACCOUNT_ACTIONS,
  serverApplicationId,
  setUpAccountApplication,
} from "@sharadox/account-web-library/account-application";
import { defineAction, listActions } from "@sharadox/account-web-library/action";
import { listApplicationLanguages } from "@sharadox/account-web-library/application-language";
import { listLanguages } from "@sharadox/account-web-library/language-list";
import { listPunishments } from "@sharadox/account-web-library/punishment";
import { listApplicationRoles } from "@sharadox/account-web-library/role";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("the account system's own Actions are nouns with ways; the Ban exceptions are among them", () => {
  const keys = ACCOUNT_ACTIONS.map(({ identifier }) => identifier);
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys).toEqual([...keys].sort());
  for (const { ways } of ACCOUNT_ACTIONS) expect(Object.keys(ways).length).toBeGreaterThan(0);
  const ways = (identifier: string) => ACCOUNT_ACTIONS.find((action) => action.identifier === identifier)!.ways;
  for (const { actionIdentifier, way } of BAN_EXCEPTIONS) expect(ways(actionIdentifier)[way]).toBeDefined();
  // A banned account can only download its data, appeal, change its Communication settings, delete itself and sign out
  // (and see its Punishments, and what it may do).
  expect(BAN_EXCEPTIONS).toEqual([
    { actionIdentifier: "account-punishment", way: "read" },
    { actionIdentifier: "punishment-review", way: "create" },
    { actionIdentifier: "sign-in", way: "delete" },
    { actionIdentifier: "account", way: "delete" },
    { actionIdentifier: "account-export", way: "read" },
    { actionIdentifier: "communication-setting", way: "read" },
    { actionIdentifier: "communication-setting", way: "write" },
    // What the account may do, so a program can disable what it may not, as the site's screens do.
    { actionIdentifier: "authorization", way: "read" },
  ]);
  expect(ways("authorization")).toEqual({ read: { requiresAuthentication: false } });
  expect(ways("account")).toEqual({
    read: { requiresAuthentication: false },
    delete: { requiresAuthentication: true },
  });
  expect(ways("sign-in")).toEqual({ delete: { requiresAuthentication: false } });
  expect(ways("identifier").write?.requiresAuthentication).toBe(true);
  // Changing what an Access is asks for a recent Authentication.
  expect(ways("access-type")).toEqual({ write: { requiresAuthentication: true } });
  // As granular as possible: a way named create is never done through write.
  const authenticated = { requiresAuthentication: true };
  expect(ways("punishment")).toEqual({ create: authenticated, delete: authenticated });
  expect(ways("punishment-role")).toEqual({ create: authenticated, delete: authenticated });
  expect(ways("rule-punishment")).toEqual({ write: authenticated, delete: authenticated });
  // Passkeys are added and deleted after a recent Authentication, as Authenticator Applications are; the account's
  // keys (only ever wrapped, never readable by the server) are the account's own to set up and change.
  expect(ways("passkey")).toEqual({ create: authenticated, delete: authenticated });
  const free = { requiresAuthentication: false };
  expect(ways("account-key")).toEqual({ create: free, read: free, write: free, delete: free });
  expect(OBSOLETE_ACCOUNT_ACTIONS).toEqual(["account-addition"]);
  for (const obsolete of OBSOLETE_ACCOUNT_ACTIONS) expect(keys).not.toContain(obsolete);
});

test("sets up the server's Application once: Actions and ways, the Index Role, the Ban Role and Punishment", async () => {
  const { server } = context;
  const { database } = server;
  const owner = await createTestAccount(database, "owner");
  await createTestAccount(database, "ana");
  const first = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  // An obsolete Action of an earlier version, found by the next start, goes.
  await defineAction(database, {
    actorAccountId: owner.accountId,
    applicationId: first.applicationId,
    identifier: "account-addition",
    ways: { write: { requiresAuthentication: false } },
  });
  const second = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  expect(second).toEqual(first);
  const application = await database.selectFrom("application").selectAll().executeTakeFirstOrThrow();
  expect(application).toMatchObject({
    id: first.applicationId,
    identifier: "example",
    owner_account_id: owner.accountId,
  });
  const actions = (await listActions(database, { applicationId: first.applicationId })).items;
  expect(
    actions.map(({ identifier, ways }) => ({
      identifier,
      ways: Object.fromEntries(ways.map(({ way, requiresAuthentication }) => [way, { requiresAuthentication }])),
    })),
  ).toEqual(ACCOUNT_ACTIONS);
  const wayCount = ACCOUNT_ACTIONS.reduce((count, { ways }) => count + Object.keys(ways).length, 0);
  const roles = (await listApplicationRoles(database, { applicationId: first.applicationId })).items;
  const index = roles.find(({ identifier }) => identifier === "index")!;
  expect(index.memberCount).toBe(2);
  expect(index.actions).toHaveLength(wayCount);
  expect(index.actions.every(({ effect }) => effect === "permission")).toBe(true);
  const ban = roles.find(({ identifier }) => identifier === "ban")!;
  expect(ban.memberCount).toBe(0);
  expect(ban.actions).toHaveLength(wayCount - BAN_EXCEPTIONS.length);
  expect(ban.actions.every(({ effect }) => effect === "prohibition")).toBe(true);
  for (const { actionIdentifier, way } of BAN_EXCEPTIONS)
    expect(ban.actions).not.toContainEqual({ actionIdentifier, way, effect: "prohibition" });
  expect((await listPunishments(database, { applicationId: first.applicationId })).items).toEqual([
    { id: expect.any(String), identifier: "ban", roleIdentifiers: ["ban"] },
  ]);
  // An account made later gets the Index Role through createAccount's applicationIdentifier.
  await createTestAccount(database, "bea", { applicationIdentifier: "example" });
  const after = (await listApplicationRoles(database, { applicationId: first.applicationId })).items;
  expect(after.find(({ identifier }) => identifier === "index")!.memberCount).toBe(3);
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

test("stores the languages the server's Application speaks, adding any the account system hasn't yet, and refuses one that isn't BCP 47", async () => {
  const { server } = context;
  const owner = await createTestAccount(server.database, "owner");
  server.application = { ...server.application, languages: ["pt"] };
  const { applicationId } = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  expect(await listApplicationLanguages(server.database, { applicationId })).toEqual(["en", "pt"]);
  // A language comes with the site's translations: declaring it is all it takes.
  server.application = { ...server.application, languages: ["pt", "FR"] };
  await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  expect(await listApplicationLanguages(server.database, { applicationId })).toEqual(["en", "fr", "pt"]);
  expect(await listLanguages(server.database)).toEqual(["en", "fr", "pt"]);
  server.application = { ...server.application, languages: ["Portuguese"] };
  await expect(setUpAccountApplication(server, { ownerAccountId: owner.accountId })).rejects.toThrow(
    `the Application "example" declares "Portuguese", which isn't a BCP 47 language`,
  );
  expect(await listApplicationLanguages(server.database, { applicationId })).toEqual(["en", "fr", "pt"]);
});
