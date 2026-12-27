import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createApplication } from "@sharadox/account-web-library/application";
import { activeIssuedPunishments } from "@sharadox/account-web-library/punishment-list";
import { listApplicationCommunications } from "@sharadox/account-web-library/communication";
import { disableCommunication } from "@sharadox/account-web-library/communication-disabled";
import { issuePunishment } from "@sharadox/account-web-library/punishment-issue";
import { liftPunishment } from "@sharadox/account-web-library/punishment-lift";
import { requestPunishmentReview } from "@sharadox/account-web-library/punishment-review";
import { addPunishmentRole, createPunishment } from "@sharadox/account-web-library/punishment";
import { createRole } from "@sharadox/account-web-library/role";
import { defineRule } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let shopId: string;
let owner: string;
let ana: string;
let accountApplicationId: string;
let issuedPunishmentId: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  ana = (await createTestAccount(database, "ana")).accountId;
  accountApplicationId = (await setUpAccountApplication(context.server, { ownerAccountId: owner })).applicationId;
  const created = await createApplication(database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  shopId = created.applicationId;
  const actor = { actorAccountId: owner, applicationId: shopId };
  await createPunishment(database, { ...actor, identifier: "ban" });
  await createRole(database, { ...actor, identifier: "ban" });
  await addPunishmentRole(database, { ...actor, punishmentIdentifier: "ban", roleIdentifier: "ban" });
  const rule = await defineRule(database, {
    actorAccountId: owner,
    applicationId: created.applicationId,
    identifier: "spam",
    punishments: [{ identifier: "ban", seconds: null }],
  });
  if (!rule.defined) throw new Error(rule.reason);
  const issued = await issuePunishment(context.server, { actorAccountId: owner, ruleId: rule.ruleId, accountId: ana });
  if (!issued.issued) throw new Error(issued.reason);
  issuedPunishmentId = issued.punishments[0]!.issuedPunishmentId;
  const review = await requestPunishmentReview(database, {
    keyring,
    accountId: ana,
    issuedPunishmentId,
    statement: "Sorry.",
  });
  if (!review.requested) throw new Error(review.reason);
});
afterEach(() => context.close());

test("the owner of the Punishment's Application lifts it: it is deleted with its reviews, like a lifted review", async () => {
  const { server } = context;
  const { database } = server;
  expect(await liftPunishment(server, { actorAccountId: ana, issuedPunishmentId })).toEqual({
    lifted: false,
    reason: "owner",
  });
  for (const id of ["junk", "01900000-0000-7000-8000-000000000000"])
    expect(await liftPunishment(server, { actorAccountId: owner, issuedPunishmentId: id })).toEqual({
      lifted: false,
      reason: "none",
    });
  expect(await liftPunishment(server, { actorAccountId: owner, issuedPunishmentId })).toEqual({
    lifted: true,
    deliver: expect.any(Function),
  });
  expect(await database.selectFrom("issued_punishment").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("punishment_review").select("id").execute()).toEqual([]);
  expect((await activeIssuedPunishments(database, { accountId: ana, applicationId: shopId })).length > 0).toBe(false);
});

test("lifting tells the account (punishment-lifted), in its bell and by Email, each where it has it on", async () => {
  const { server } = context;
  const { database } = server;
  const lifted = await liftPunishment(server, { actorAccountId: owner, issuedPunishmentId, now: 7_000 });
  if (!lifted.lifted) throw new Error(lifted.reason);
  context.communications.length = 0;
  await lifted.deliver();
  expect(context.communications.map(({ address, content }) => ({ address, content }))).toEqual([
    { address: "ana@example.com", content: { type: "punishment-lifted", application: "shop" } },
  ]);
  expect(
    (await listApplicationCommunications(database, { accountId: ana, applicationId: accountApplicationId })).items.map(
      ({ identifier, createdAt }) => ({ identifier, createdAt }),
    ),
  ).toContainEqual({ identifier: "punishment-lifted", createdAt: new Date(7_000) });
});

test("lifting tells the account nowhere it turned punishment-lifted off", async () => {
  const { server } = context;
  const { database } = server;
  const contact = await database
    .selectFrom("account_contact")
    .select("contact_id")
    .where("account_id", "=", ana)
    .executeTakeFirstOrThrow();
  await disableCommunication(database, {
    accountId: ana,
    identifier: "punishment-lifted",
    type: "contact",
    contactId: contact.contact_id,
  });
  await disableCommunication(database, {
    accountId: ana,
    identifier: "punishment-lifted",
    type: "application",
    applicationId: accountApplicationId,
  });
  const lifted = await liftPunishment(server, { actorAccountId: owner, issuedPunishmentId });
  if (!lifted.lifted) throw new Error(lifted.reason);
  context.communications.length = 0;
  const before = await database.selectFrom("application_communication").select("id").execute();
  await lifted.deliver();
  expect(context.communications).toEqual([]);
  expect(await database.selectFrom("application_communication").select("id").execute()).toEqual(before);
});

test("a Punishment whose account is gone is lifted without telling anyone", async () => {
  const { server } = context;
  const { database } = server;
  await database.deleteFrom("account").where("id", "=", ana).execute();
  const lifted = await liftPunishment(server, { actorAccountId: owner, issuedPunishmentId });
  if (!lifted.lifted) throw new Error(lifted.reason);
  context.communications.length = 0;
  await lifted.deliver();
  expect(context.communications).toEqual([]);
});
