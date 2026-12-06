import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/**
 * The day a moment falls on, in UTC (`yyyy-mm-dd`): activity is kept by day.
 *
 * @example
 * activityDay(Date.UTC(2026, 11, 6, 23, 59)); // "2026-12-06"
 */
export function activityDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Records that an account was active today (its own Sign In, or the use of one of its Accesses): one statement that
 * writes only when the stored day is older than today, so it costs nothing more the rest of the day. Moving the day
 * forward starts a new idle period, so the inactivity warnings of the last one are deleted with it.
 *
 * @example
 * await recordActivity(database, { accountId: access.accountId, now });
 */
export async function recordActivity(
  database: Kysely<AccountDatabase>,
  { accountId, now = Date.now() }: { accountId: string; now?: number },
): Promise<void> {
  const day = activityDay(now);
  await database
    .with("moved", (database) =>
      database
        .insertInto("account_activity")
        .values({ account_id: accountId, active_on: day })
        .onConflict((conflict) =>
          conflict
            .column("account_id")
            .doUpdateSet({ active_on: day })
            .where("account_activity.active_on", "<", sql<Date>`${day}::date`),
        )
        .returning("account_id"),
    )
    .deleteFrom("inactivity_warning")
    .where("account_id", "in", (database) => database.selectFrom("moved").select("account_id"))
    .execute();
}

/**
 * The last day an account was active (`yyyy-mm-dd`, UTC): the day last recorded, else the day it was created;
 * undefined for an account that doesn't exist.
 *
 * @example
 * const lastActiveOn = await readLastActiveDay(database, { accountId }); // "2026-12-06"
 */
export async function readLastActiveDay(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<string | undefined> {
  const row = await database
    .selectFrom("account")
    .leftJoin("account_activity", "account_activity.account_id", "account.id")
    .select(
      sql<string>`to_char(coalesce(account_activity.active_on, (account.created_at at time zone 'UTC')::date), 'YYYY-MM-DD')`.as(
        "active_on",
      ),
    )
    .where("account.id", "=", accountId)
    .executeTakeFirst();
  return row?.active_on;
}
