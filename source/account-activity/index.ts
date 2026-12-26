import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { INACTIVITY_WARNING_STAGES } from "@sharadox/account-web-library/inactivity-warning-stage";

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
  // A new idle period starts: its warnings go, every stage's, in the same statement as the move.
  await sql`
    with moved as (
      insert into account_activity (account_id, active_on) values (${accountId}, ${day}::date)
      on conflict (account_id) do update set active_on = excluded.active_on
        where account_activity.active_on < excluded.active_on
      returning account_id
    )
    ${sql.join(
      INACTIVITY_WARNING_STAGES.map(
        ({ table }) => sql`, ${sql.id(`${table}_gone`)} as (
      delete from ${sql.table(table)} where account_id in (select account_id from moved) returning id
    )`,
      ),
      sql``,
    )}
    select count(*) from moved
  `.execute(database);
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
