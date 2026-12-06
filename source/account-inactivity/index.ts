import { sql } from "kysely";
import { activityDay } from "@sharadox/account-web-library/account-activity";
import { accountLanguage } from "@sharadox/account-web-library/account-language";
import { deleteAccount } from "@sharadox/account-web-library/account-deletion";
import type { InactiveAccountHandling } from "@sharadox/account-web-library/account-inactivity/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { isCommunicationEnabled } from "@sharadox/account-web-library/communication-disabled";
import { sealCommunicationDisabling } from "@sharadox/account-web-library/communication-disabling-link";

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
 * for every account, Application owners included, and warns the others by email at each `inactivity_warning_stage`
 * (6, 3 and 1 months before), unless
 * they turned the `inactivity-warning` Communication off (the email's link does that without a Sign In). An account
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
  const stages = await database
    .selectFrom("inactivity_warning_stage")
    .select(["id", "months_before_deletion"])
    .orderBy("months_before_deletion", "desc")
    .execute();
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
          select min(months_before_deletion) from inactivity_warning_stage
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
    const reached = stages.filter(({ months_before_deletion }) => months_before_deletion >= monthsLeft);
    const recorded = await database
      .insertInto("inactivity_warning")
      .values(reached.map(({ id }) => ({ account_id: accountId, inactivity_warning_stage_id: id })))
      .onConflict((conflict) => conflict.columns(["account_id", "inactivity_warning_stage_id"]).doNothing())
      .returning(["id", "inactivity_warning_stage_id"])
      .execute();
    const urgent = reached.at(-1)!;
    if (!recorded.some((warning) => warning.inactivity_warning_stage_id === urgent.id)) continue;
    if (!(await isCommunicationEnabled(database, { accountId, identifier: INACTIVITY_WARNING_COMMUNICATION })))
      continue;
    const emails = await database
      .selectFrom("account_contact")
      .innerJoin("email", "email.contact_id", "account_contact.contact_id")
      .select("email.address")
      .where("account_contact.account_id", "=", accountId)
      .orderBy("email.address")
      .execute();
    const ticket = sealCommunicationDisabling(server, {
      accountId,
      identifier: INACTIVITY_WARNING_COMMUNICATION,
      now,
    });
    const language = await accountLanguage(server, { accountId });
    try {
      for (const { address } of emails)
        await server.emailChannel.notify({
          address,
          language,
          notice: { kind: "inactivity-warning", monthsLeft, deletionOn, ticket },
        });
      handling.inactivityWarnings += 1;
    } catch {
      await database
        .deleteFrom("inactivity_warning")
        .where(
          "id",
          "in",
          recorded.map(({ id }) => id),
        )
        .execute();
      handling.inactivityWarningsFailed += 1;
    }
  }
  return handling;
}
