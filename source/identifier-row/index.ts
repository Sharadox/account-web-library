import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { IdentifierRowTable } from "@sharadox/account-web-library/identifier-row/type";

/**
 * The id of a Communication's or a branch's row, added the first time it is used. Found without regard to case; the
 * identifier is checked by the table (kebab-case, or a branch name).
 *
 * @example
 * const communicationId = await identifierRowId(database, "communication", "punishment-issued");
 */
export async function identifierRowId(
  database: Kysely<AccountDatabase>,
  table: IdentifierRowTable,
  identifier: string,
): Promise<string> {
  await sql`insert into ${sql.table(table)} (identifier) values (${identifier})
    on conflict ((lower(identifier))) do nothing`.execute(database);
  return (await findIdentifierRowId(database, table, identifier))!;
}

/**
 * The id of a Communication's or a branch's row by its identifier (without regard to case), or undefined when there
 * is none.
 *
 * @example
 * const branchId = await findIdentifierRowId(database, "branch", "development");
 */
export async function findIdentifierRowId(
  database: Kysely<AccountDatabase>,
  table: IdentifierRowTable,
  identifier: string,
): Promise<string | undefined> {
  const { rows } = await sql<{ id: string }>`select id from ${sql.table(table)}
    where lower(identifier) = lower(${identifier})`.execute(database);
  return rows[0]?.id;
}
