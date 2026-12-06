import type { Kysely, Transaction } from "kysely";

/**
 * Runs `work` in a transaction: the one `database` already is, or a new one (Postgres transactions don't nest), so
 * a function can be all-or-nothing on its own and still join a caller's transaction.
 *
 * @example
 * await inTransaction(database, async (transaction) => {
 *   await transaction.insertInto("access").values(row).execute();
 *   await transaction.insertInto("access_action").values(actions).execute();
 * });
 */
export function inTransaction<Schema, Result>(
  database: Kysely<Schema>,
  work: (transaction: Kysely<Schema>) => Promise<Result>,
): Promise<Result> {
  if (database.isTransaction) return work(database);
  return database.transaction().execute((transaction: Transaction<Schema>) => work(transaction));
}
