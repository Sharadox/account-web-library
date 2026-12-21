import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";

/** The transaction setting the account system's audit trigger reads: the acting Application Account's id. */
const ACTOR_SETTING = "account.actor";

/**
 * Sets who acts, for the rest of the transaction, in `account` and in every other schema whose rows name Application
 * Accounts (a key to `account.application_account`, as database-web-library's `auditMigration` gives each audited
 * table with that actor table): each one's `<schema>.actor`, the setting its audit trigger reads by default. One
 * statement, whatever the number of schemas.
 */
const setActor = (transaction: Kysely<AccountDatabase>, applicationAccountId: string) =>
  sql`select set_config(setting, ${applicationAccountId}, true) from (
    select ${ACTOR_SETTING} as setting
    union select key_schema.nspname || '.actor' from pg_constraint key
      join pg_namespace key_schema on key_schema.oid = key.connamespace
      where key.contype = 'f' and key.confrelid = 'account.application_account'::regclass
        and key_schema.nspname ~ '^[a-z_][a-z0-9_]*$'
  ) settings`.execute(transaction);

/**
 * Runs `work` in a transaction (the one `database` is, or a new one) acting as an account's Application Account in
 * an Application (the one the request came through, for example the account site's own): every row made or changed
 * in it records that Application Account in `created_by` / `last_updated_by` (the database's `audit_row` trigger reads
 * the transaction-local setting `account.actor`). The same goes for every other schema whose rows name Application
 * Accounts (a platform's, audited with database-web-library's `auditMigration({ schema, actorTable:
 * "account.application_account" })`): its `<schema>.actor` is set too, so code writing in several schemas in one
 * transaction never sets an actor by hand. Outside it, rows record nobody (null), as a system job does. Throws when the
 * account has no Application Account there.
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
    await setActor(transaction, acting.id);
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
