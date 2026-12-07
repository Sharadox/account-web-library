import { afterEach, beforeEach, expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import { createApplication } from "@sharadox/account-web-library/application";
import {
  addPunishmentRole,
  createPunishment,
  deletePunishment,
  listPunishments,
  removePunishmentRole,
} from "@sharadox/account-web-library/punishment";
import { createRole } from "@sharadox/account-web-library/role";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let applicationId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "ana")).accountId;
  const created = await createApplication(context.server.database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
});
afterEach(() => context.close());

test("the owner defines Punishments and the Roles they give, and deletes them", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  expect(await createPunishment(database, { ...actor, identifier: "Mute" })).toEqual({
    created: true,
    punishmentId: expect.any(String),
  });
  expect(await createPunishment(database, { ...actor, identifier: "mute" })).toEqual({
    created: false,
    reason: "defined-identifier-taken",
  });
  expect(await createPunishment(database, { ...actor, identifier: " mute" })).toEqual({
    created: false,
    reason: "defined-identifier-invalid",
  });
  await createPunishment(database, { ...actor, identifier: "ban" });
  await createRole(database, { ...actor, identifier: "muted" });
  await createRole(database, { ...actor, identifier: "quiet" });
  const link = { ...actor, punishmentIdentifier: "mute" };
  expect(await addPunishmentRole(database, { ...link, roleIdentifier: "quiet" })).toEqual({ added: true });
  await addPunishmentRole(database, { ...link, roleIdentifier: "quiet" });
  await addPunishmentRole(database, { ...link, roleIdentifier: "Muted" });
  expect((await listPunishments(database, { applicationId })).items).toEqual([
    { id: expect.any(String), identifier: "ban", roleIdentifiers: [] },
    { id: expect.any(String), identifier: "Mute", roleIdentifiers: ["muted", "quiet"] },
  ]);
  expect(await readPagesOfOne((page) => listPunishments(database, { applicationId, ...page }))).toEqual(
    (await listPunishments(database, { applicationId })).items,
  );
  expect(await removePunishmentRole(database, { ...link, roleIdentifier: "quiet" })).toEqual({ removed: true });
  expect(await addPunishmentRole(database, { ...link, roleIdentifier: "none" })).toEqual({
    added: false,
    reason: "none",
  });
  expect(
    await removePunishmentRole(database, { ...actor, punishmentIdentifier: "none", roleIdentifier: "quiet" }),
  ).toEqual({
    removed: false,
    reason: "none",
  });
  expect((await listPunishments(database, { applicationId })).items[1]!.roleIdentifiers).toEqual(["muted"]);
  expect(await deletePunishment(database, { ...actor, identifier: "MUTE" })).toEqual({ deleted: true });
  expect(await deletePunishment(database, { ...actor, identifier: "mute" })).toEqual({
    deleted: false,
    reason: "none",
  });
});

test("only the owner, and never a Role of another Application", async () => {
  const { database } = context.server;
  const bea = (await createTestAccount(database, "bea")).accountId;
  const actor = { actorAccountId: bea, applicationId };
  expect(await createPunishment(database, { ...actor, identifier: "mute" })).toEqual({
    created: false,
    reason: "owner",
  });
  expect(await deletePunishment(database, { ...actor, identifier: "mute" })).toEqual({
    deleted: false,
    reason: "owner",
  });
  const link = { ...actor, punishmentIdentifier: "mute", roleIdentifier: "index" };
  expect(await addPunishmentRole(database, link)).toEqual({ added: false, reason: "owner" });
  expect(await removePunishmentRole(database, link)).toEqual({ removed: false, reason: "owner" });
  const blog = await createApplication(database, { ownerAccountId: owner, identifier: "blog" });
  if (!blog.created) throw new Error(blog.reason);
  const punishment = await createPunishment(database, { actorAccountId: owner, applicationId, identifier: "mute" });
  if (!punishment.created) throw new Error(punishment.reason);
  const otherRole = await database
    .selectFrom("role")
    .select("id")
    .where("application_id", "=", blog.applicationId)
    .executeTakeFirstOrThrow();
  await expect(
    database
      .insertInto("punishment_role")
      .values({ punishment_id: punishment.punishmentId, role_id: otherRole.id })
      .execute(),
  ).rejects.toThrow(/its own application/);
});
