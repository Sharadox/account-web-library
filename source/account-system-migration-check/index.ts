import { sql, type Kysely } from "kysely";
import { PROTECTION_MIGRATION_TABLE, protectionMigrations } from "@sharadox/protection-web-library/protection-migrate";
import { ACCOUNT_MIGRATION_TABLE, accountMigrations } from "@sharadox/account-web-library/account-migration";
import type { AccountSystemMigrationState } from "@sharadox/account-web-library/account-system-migration-check/type";
import { findAccountSystemSchema } from "@sharadox/account-web-library/account-system-schema";

/** The names a migration table of a schema records; none when the table isn't there yet. Reads only. */
async function appliedNames<Schema>(database: Kysely<Schema>, schema: string, table: string): Promise<string[]> {
  const { rows } = await sql<{
    found: string | null;
  }>`select to_regclass(${`${schema}.${table}`})::text as found`.execute(database);
  if (rows[0]?.found === null) return [];
  const records = await sql<{ name: string }>`select name from ${sql.id(schema, table)} order by name`.execute(
    database,
  );
  return records.rows.map(({ name }) => name);
}

/**
 * How a database stands against the account system's migrations, without changing anything (no lock, no table
 * made), reading the records where they are (`account`, or `index` before 0016) whatever the session's search path:
 * what this code would apply, and what the database applied that this code doesn't know. For deployments that
 * must not migrate a shared database (feature previews), to say what they run against.
 *
 * @example
 * const { pending, unknown } = await checkAccountSystemMigrations(database);
 */
export async function checkAccountSystemMigrations<Schema>(
  database: Kysely<Schema>,
): Promise<AccountSystemMigrationState> {
  const schema = await findAccountSystemSchema(database);
  const pending: string[] = [];
  const unknown: string[] = [];
  for (const [library, table, migrations] of [
    ["protection", PROTECTION_MIGRATION_TABLE, protectionMigrations],
    ["account", ACCOUNT_MIGRATION_TABLE, accountMigrations],
  ] as const) {
    const applied = new Set(await appliedNames(database, schema, table));
    const known = new Set(migrations.map(({ name }) => name));
    pending.push(...migrations.filter(({ name }) => !applied.has(name)).map(({ name }) => `${library}/${name}`));
    unknown.push(...[...applied].filter((name) => !known.has(name)).map((name) => `${library}/${name}`));
  }
  return { pending, unknown };
}
