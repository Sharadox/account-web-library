import { sql } from "kysely";
import { activityDay } from "@sharadox/account-web-library/account-activity";
import { deleteAccount } from "@sharadox/account-web-library/account-delete";
import type { InactiveAccountHandling } from "@sharadox/account-web-library/account-inactivity/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { communicate } from "@sharadox/account-web-library/communication";
import { INACTIVITY_WARNING_STAGES } from "@sharadox/account-web-library/inactivity-warning-stage";
import type { InactivityWarningStage } from "@sharadox/account-web-library/inactivity-warning-stage/type";

/** The identifier of the Communication that warns an account it will be deleted for inactivity. */
export const INACTIVITY_WARNING_COMMUNICATION = "inactivity-warning";

interface Idle {
  account_id: string;
  /** 0: two years have passed; else the months before the deletion of the most urgent stage reached. */
  months_left: number;
  /** `yyyy-mm-dd`. */
  deletion_on: string;
}

/**
 * Deletes the accounts with no activity (Sign Ins, use of their Accesses; see `recordActivity`) for two years, the same
 * for every account, Application owners included, and warns the others at each of `INACTIVITY_WARNING_STAGES`
 * (6, 3 and 1 months before), in their bell and by email to each of their Contacts, wherever they didn't turn the
 * `inactivity-warning` Communication off (each email's link does that for its Contact without a Sign In). An account
 * never active counts from the day it was created. Each warning is recorded before it is sent, and sent only when
 * newly recorded, so running again sends nothing twice; after a long gap, only the most urgent one is sent (the others
 * are recorded with it). A warning that can't be sent is forgotten, to be tried on the next run. Each account's
 * emails are in its language (`accountLanguage`: English unless it chose another). Run from `runAccountMaintenance`.
 *
 * @example
 * const handling = await handleInactiveAccounts(server, { now });
 */
export async function handleInactiveAccounts(
  server: AccountServer,
  { now = Date.now() }: { now?: number } = {},
): Promise<InactiveAccountHandling> {
  const { database } = server;
  const today = activityDay(now);
  const { rows } = await sql<Idle>`
    with last as (
      select account.id as account_id,
        coalesce(account_activity.active_on, (account.created_at at time zone 'UTC')::date) as active_on
      from account
      left join account_activity on account_activity.account_id = account.id
    )
    , due as (
      select account_id, active_on,
        case when active_on + interval '24 months' <= ${today}::date then 0 else (
          select min(months_before_deletion) from (values ${sql.join(
            INACTIVITY_WARNING_STAGES.map(({ monthsBeforeDeletion }) => sql`(${monthsBeforeDeletion}::integer)`),
          )}) as stage (months_before_deletion)
          where active_on + make_interval(months => 24 - months_before_deletion) <= ${today}::date
        ) end as months_left
      from last
    )
    select account_id, months_left, to_char(active_on + interval '24 months', 'YYYY-MM-DD') as deletion_on
    from due
    where months_left is not null
    order by account_id
  `.execute(database);
  const handling: InactiveAccountHandling = {
    inactiveAccountsDeleted: 0,
    inactivityWarnings: 0,
    inactivityWarningsFailed: 0,
  };
  for (const { account_id: accountId, months_left: monthsLeft, deletion_on: deletionOn } of rows) {
    if (monthsLeft === 0) {
      // Counted only when done (`deleteAccount` may refuse; it is tried again on the next run).
      handling.inactiveAccountsDeleted += Number((await deleteAccount(server, { accountId })).deleted);
      continue;
    }
    const reached = INACTIVITY_WARNING_STAGES.filter(({ monthsBeforeDeletion }) => monthsBeforeDeletion >= monthsLeft);
    // Each stage reached is recorded once per idle period; the most urgent one, new, is what this run sends.
    const recorded: InactivityWarningStage["table"][] = [];
    for (const { table } of reached) {
      const row = await database
        .insertInto(table)
        .values({ account_id: accountId })
        .onConflict((conflict) => conflict.column("account_id").doNothing())
        .returning("id")
        .executeTakeFirst();
      if (row) recorded.push(table);
    }
    if (!recorded.includes(reached.at(-1)!.table)) continue;
    try {
      const sent = await communicate(server, {
        accountId,
        content: { kind: INACTIVITY_WARNING_COMMUNICATION, monthsLeft, deletionOn },
        now,
      });
      // Counted when it reached the account somewhere (it may have turned the warnings off everywhere).
      if (sent.application || sent.contacts > 0) handling.inactivityWarnings += 1;
    } catch {
      for (const table of recorded) await database.deleteFrom(table).where("account_id", "=", accountId).execute();
      handling.inactivityWarningsFailed += 1;
    }
  }
  return handling;
}
