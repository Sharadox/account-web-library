import type { Way, WayTables } from "@sharadox/account-web-library/way/type";

/** The four ways an Action is done, in this order everywhere. */
export const WAYS: readonly Way[] = ["create", "read", "write", "delete"];

/**
 * Whether a value is one of the four ways.
 *
 * @example
 * if (!isWay(form.get("way"))) return { reason: "way-invalid" };
 */
export function isWay(value: unknown): value is Way {
  return WAYS.includes(value as Way);
}

/**
 * The tables of a way (its Action rows, the Authentication requirement, Roles' links and their Permission and
 * Prohibition, Accesses' specific Authorizations), typed as `create`'s, whose shape every way shares.
 *
 * @example
 * const tables = wayTables("read");
 * await database.selectFrom(tables.action).select("action_id").execute();
 */
export function wayTables(way: Way): WayTables {
  return {
    action: `action_${way}`,
    actionColumn: `action_${way}_id`,
    authenticationRequired: `authentication_required_action_${way}`,
    roleAction: `role_action_${way}`,
    roleActionColumn: `role_action_${way}_id`,
    permission: `role_action_${way}_permission`,
    prohibition: `role_action_${way}_prohibition`,
    accessAction: `access_action_${way}`,
  } as unknown as WayTables;
}
