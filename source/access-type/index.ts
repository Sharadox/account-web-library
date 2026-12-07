import { sql, type RawBuilder } from "kysely";
import type { AccessType, AccessTypeTable } from "@sharadox/account-web-library/access-type/type";

/** Every type of Access, in this order everywhere (each a table of its own: `access_human`…). */
export const ACCESS_TYPES: readonly AccessType[] = ["human", "artificial-intelligence", "application"];

/**
 * Whether a value is a type of Access.
 *
 * @example
 * if (!isAccessType(form.get("type"))) return { status: "refused", reason: "type" };
 */
export function isAccessType(value: unknown): value is AccessType {
  return ACCESS_TYPES.includes(value as AccessType);
}

/**
 * The table holding the Accesses of a type: `access_` and the type in snake case.
 *
 * @example
 * accessTypeTable("artificial-intelligence"); // "access_artificial_intelligence"
 */
export function accessTypeTable(type: AccessType): AccessTypeTable {
  return `access_${type.replaceAll("-", "_")}` as AccessTypeTable;
}

/**
 * An SQL expression for the type of the Access whose id is in `accessIdColumn`: the type whose table has its row.
 *
 * @example
 * const rows = await database.selectFrom("access").select(accessTypeOf("access.id").as("type")).execute();
 */
export function accessTypeOf(accessIdColumn: string): RawBuilder<AccessType> {
  const column = sql.ref(accessIdColumn);
  return sql<AccessType>`case
    when exists (select 1 from access_human where access_id = ${column}) then 'human'
    when exists (select 1 from access_artificial_intelligence where access_id = ${column}) then 'artificial-intelligence'
    when exists (select 1 from access_application where access_id = ${column}) then 'application' end`;
}
