// Every type of Access, and the check that a value is one. Kept apart from the database's modules, which re-export them, so client pieces take them without kysely.

import type { AccessType } from "@sharadox/account-web-library/access-type/type";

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
