import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { FixedKindTable, KindTable } from "@sharadox/account-web-library/kind/type";

/**
 * The id of a kind's row (a Notification type, a Communication, a branch, a file area or thing, a language), added
 * the first time it is used: a new kind is a new row, never a new column. Found without regard to case; the
 * identifier is checked by the table (kebab-case, a branch name, or BCP 47).
 *
 * @example
 * const notificationTypeId = await kindId(database, "notification_type", "punishment-issued");
 */
export async function kindId(database: Kysely<AccountDatabase>, table: KindTable, identifier: string): Promise<string> {
  await sql`insert into ${sql.table(table)} (identifier) values (${identifier})
    on conflict ((lower(identifier))) do nothing`.execute(database);
  return (await findKindId(database, table, identifier))!;
}

/**
 * The id of a kind's row by its identifier (without regard to case), or undefined when there is none.
 *
 * @example
 * const upheld = await findKindId(database, "punishment_review_outcome", "upheld");
 */
export async function findKindId(
  database: Kysely<AccountDatabase>,
  table: KindTable | FixedKindTable,
  identifier: string,
): Promise<string | undefined> {
  const { rows } = await sql<{ id: string }>`select id from ${sql.table(table)}
    where lower(identifier) = lower(${identifier})`.execute(database);
  return rows[0]?.id;
}
