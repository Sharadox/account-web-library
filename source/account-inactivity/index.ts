import { sql } from "kysely";
import { activityDay } from "@sharadox/account-web-library/account-activity";
import { deleteAccount } from "@sharadox/account-web-library/account-deletion";
import type { InactiveAccountHandling } from "@sharadox/account-web-library/account-inactivity/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { isCommunicationEnabled } from "@sharadox/account-web-library/communication-disabled";
import { sealCommunicationDisabling } from "@sharadox/account-web-library/communication-disabling-link";

/** The identifier of the Communication that warns an account it will be deleted for inactivity. */
export const INACTIVITY_WARNING_COMMUNICATION = "inactivity-warning";

/** The months left at each warning, the most urgent last. */
const WARNINGS = [6, 3, 1] as const;

type MonthsLeft = (typeof WARNINGS)[number];

interface Idle {
  account_id: string;
  /** 0: two years have passed. */
  months_left: MonthsLeft | 0;
  /** `yyyy-mm-dd`. */
  deletion_on: string;
}

/**
 * Deletes the accounts with no activity (Sign Ins, use of their Accesses; see `recordActivity`) for two years, the same
 * for every account, Application owners included, and warns the others by email 6, 3 and 1 months before, unless
 * they turned the `inactivity-warning` Communication off (the email's link does that without a Sign In). An account
 * never active counts from the day it was created. Each warning is recorded before it is sent, and sent only when
 * newly recorded, so running again sends nothing twice; after a long gap, only the most urgent one is sent (the others
 * are recorded with it). A warning that can't be sent is forgotten, to be tried on the next run. `language` is the one
 * the emails are written in (accounts keep none). Run from `runAccountMaintenance`.
 *
 * @example
 * const handling = await handleInactiveAccounts(server, { now, language: "pt-PT" });
 */
export async function handleInactiveAccounts(
  server: AccountServer,
  { now = Date.now(), language = "en" }: { now?: number; language?: string } = {},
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
    select account_id,
      case
        when active_on + interval '24 months' <= ${today}::date then 0
        when active_on + interval '23 months' <= ${today}::date then 1
        when active_on + interval '21 months' <= ${today}::date then 3
        else 6
      end as months_left,
      to_char(active_on + interval '24 months', 'YYYY-MM-DD') as deletion_on
    from last
    where active_on + interval '18 months' <= ${today}::date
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
    const recorded = await database
      .insertInto("inactivity_warning")
      .values(
        WARNINGS.filter((warning) => warning >= monthsLeft).map((warning) => ({
          account_id: accountId,
          months_left: warning,
        })),
      )
      .onConflict((conflict) => conflict.columns(["account_id", "months_left"]).doNothing())
      .returning(["id", "months_left"])
      .execute();
    if (!recorded.some((warning) => warning.months_left === monthsLeft)) continue;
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
