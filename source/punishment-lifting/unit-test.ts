import { afterEach, beforeEach, expect, test } from "vitest";
import { liftPunishment } from "@sharadox/account-web-library/punishment-lifting";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestRule } from "@sharadox/account-web-library/test-rule";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("the owner of the Punishment's Application lifts it: it is deleted with its reviews, like a lifted review", async () => {
  const { database } = test_.server;
  const owner = await createTestAccount(database, "owner");
  const ana = await createTestAccount(database, "ana");
  const rule = await createTestRule(database, {
    applicationId: await createTestApplication(database, owner.accountId, "shop"),
    identifier: "spam",
  });
  const { id: punishmentId } = await database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("punishment_contact")
    .values({ punishment_id: punishmentId, contact_id: ana.contactId })
    .execute();
  await database.insertInto("punishment_review").values({ punishment_id: punishmentId, statement: "Sorry." }).execute();
  expect(await liftPunishment(database, { actorAccountId: ana.accountId, punishmentId })).toEqual({
    lifted: false,
    reason: "owner",
  });
  for (const id of ["junk", "01900000-0000-7000-8000-000000000000"])
    expect(await liftPunishment(database, { actorAccountId: owner.accountId, punishmentId: id })).toEqual({
      lifted: false,
      reason: "none",
    });
  expect(await liftPunishment(database, { actorAccountId: owner.accountId, punishmentId })).toEqual({ lifted: true });
  expect(await database.selectFrom("punishment").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("punishment_review").select("id").execute()).toEqual([]);
});
