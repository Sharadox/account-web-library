import { sql, type RawBuilder } from "kysely";

/**
 * A condition matching an identifier column without regard to case (`abc` finds `aBc`), the way the database's
 * unique indexes on `lower(identifier)` compare them, so the lookup uses those indexes.
 *
 * @example
 * database.selectFrom("application").selectAll().where(identifierIs("application.identifier", "Shop"));
 */
export function identifierIs(column: string, value: string): RawBuilder<boolean> {
  return sql<boolean>`lower(${sql.ref(column)}) = lower(${value})`;
}

/**
 * The conflict target of an identifier column's unique index (`lower(identifier)`, after its scope's column if it has
 * one), for upserts that must meet the index without regard to case.
 *
 * @example
 * database
 *   .insertInto("action")
 *   .values({ application_id, identifier })
 *   .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doNothing());
 */
export function identifierConflict(scope?: string): RawBuilder<unknown> {
  return scope === undefined ? sql`(lower(identifier))` : sql`${sql.ref(scope)}, (lower(identifier))`;
}
