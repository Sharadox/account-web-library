import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";

/** The transaction setting the audit trigger reads: the acting Application Account's id. */
const ACTOR_SETTING = "account.actor";

/**
 * Runs `work` in a transaction (the one `database` is, or a new one) acting as an account's Application Account in
 * an Application (the one the request came through, for example the account site's own): every row made or changed
 * in it records that Application Account in `created_by` / `last_updated_by` (the database's `audit_row` trigger reads
 * the transaction-local setting `account.actor`). Outside it, rows record nobody (null), as a system job does. Throws
 * when the account has no Application Account there.
 *
 * @example
 * await asActor(server.database, { accountId: access.accountId, applicationId: access.applicationId }, (database) =>
 *   setAccountName(database, { accountId: access.accountId, name }),
 * );
 */
export function asActor<Result>(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId }: { accountId: string; applicationId: string },
  work: (database: Kysely<AccountDatabase>, applicationAccountId: string) => Promise<Result>,
): Promise<Result> {
  return inTransaction(database, async (transaction) => {
    const acting = await transaction
      .selectFrom("application_account")
      .select("id")
      .where("account_id", "=", accountId)
      .where("application_id", "=", applicationId)
      .executeTakeFirst();
    if (!acting) throw new Error("the account has no Application Account in that Application");
    await sql`select set_config(${ACTOR_SETTING}, ${acting.id}, true)`.execute(transaction);
    return work(transaction, acting.id);
  });
}

/**
 * The Application Account a transaction acts as (`asActor`), or null (a system job).
 *
 * @example
 * const actor = await readActor(transaction);
 */
export async function readActor(database: Kysely<AccountDatabase>): Promise<string | null> {
  const { rows } = await sql<{
    actor: string | null;
  }>`select nullif(current_setting(${ACTOR_SETTING}, true), '') as actor`.execute(database);
  return rows[0]!.actor;
}
