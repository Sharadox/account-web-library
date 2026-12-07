import { findKindId } from "@sharadox/account-web-library/kind";
import { afterEach, beforeEach, expect, test } from "vitest";
import { sql } from "kysely";
import { activityDay, readLastActiveDay, recordActivity } from "@sharadox/account-web-library/account-activity";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const DAY = 86_400_000;
const DECEMBER_SIXTH = Date.UTC(2026, 11, 6, 23, 59);

test("the activity day is the UTC date of a moment", () => {
  expect(activityDay(DECEMBER_SIXTH)).toBe("2026-12-06");
  expect(activityDay(Date.UTC(2026, 11, 7))).toBe("2026-12-07");
});

test("records the day once, moves it forward only, and starts a new idle period then", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  // A row's creation time never changes (the audit trigger keeps it); a test sets it with the trigger off.
  await sql`alter table account disable trigger audit`.execute(database);
  await sql`update account set created_at = '2024-01-02T10:00:00Z' where id = ${accountId}`.execute(database);
  await sql`alter table account enable trigger audit`.execute(database);
  expect(await readLastActiveDay(database, { accountId })).toBe("2024-01-02");
  await database
    .insertInto("inactivity_warning")
    .values([
      {
        account_id: accountId,
        inactivity_warning_stage_id: (await findKindId(database, "inactivity_warning_stage", "six-months"))!,
      },
      {
        account_id: accountId,
        inactivity_warning_stage_id: (await findKindId(database, "inactivity_warning_stage", "three-months"))!,
      },
    ])
    .execute();
  await recordActivity(database, { accountId, now: DECEMBER_SIXTH });
  expect(await readLastActiveDay(database, { accountId })).toBe("2026-12-06");
  expect(await database.selectFrom("inactivity_warning").select("id").execute()).toEqual([]);
  await database
    .insertInto("inactivity_warning")
    .values({
      account_id: accountId,
      inactivity_warning_stage_id: (await findKindId(database, "inactivity_warning_stage", "six-months"))!,
    })
    .execute();
  // The same day and an earlier one change nothing, warnings included.
  await recordActivity(database, { accountId, now: DECEMBER_SIXTH - 60_000 });
  await recordActivity(database, { accountId, now: DECEMBER_SIXTH - 2 * DAY });
  expect(await readLastActiveDay(database, { accountId })).toBe("2026-12-06");
  expect(await database.selectFrom("inactivity_warning").select("id").execute()).toHaveLength(1);
  await recordActivity(database, { accountId, now: DECEMBER_SIXTH + DAY });
  expect(await readLastActiveDay(database, { accountId })).toBe("2026-12-07");
  expect(await database.selectFrom("inactivity_warning").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("account_activity").select("account_id").execute()).toEqual([
    { account_id: accountId },
  ]);
});

test("an account that doesn't exist has no last active day", async () => {
  expect(
    await readLastActiveDay(context.server.database, { accountId: "01900000-0000-7000-8000-000000000000" }),
  ).toBeUndefined();
});

test("records today by default", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  await recordActivity(database, { accountId });
  expect(await readLastActiveDay(database, { accountId })).toBe(activityDay(Date.now()));
});
