import { sql, type Kysely } from "kysely";

/**
 * The account system's own Postgres schema (owner's decision, 2026-12-20: one database per domain, one schema per
 * application, named after its product). Every table, function and migration record of the account and protection
 * libraries lives there since migration `0016-account-schema`. Give it to the site's connections:
 * `createDatabase({ ...readDatabaseConfiguration(), schema: ACCOUNT_SCHEMA })`.
 *
 * @example
 * import { ACCOUNT_SCHEMA } from "@sharadox/account-web-library/account-system-schema";
 * const database = createDatabase<AccountServerDatabase>({ connectionString, schema: ACCOUNT_SCHEMA }); // "account"
 */
export const ACCOUNT_SCHEMA = "account";

/**
 * Where a database keeps the account system's migration records now, whatever the session's search path: `account`
 * (since 0016), `index` (a database migrated to 0005 but not yet 0016), or `public` (a new database, where its first
 * migrations start). Reads only.
 *
 * @example
 * await findAccountSystemSchema(database); // "account"
 */
export async function findAccountSystemSchema<Schema>(
  database: Kysely<Schema>,
): Promise<typeof ACCOUNT_SCHEMA | "index" | "public"> {
  const { rows } = await sql<{ account: boolean; index: boolean }>`select
    to_regclass(${`${ACCOUNT_SCHEMA}.account_migration`}) is not null as account,
    to_regclass('index.account_migration') is not null as index`.execute(database);
  if (rows[0]!.account) return ACCOUNT_SCHEMA;
  return rows[0]!.index ? "index" : "public";
}
