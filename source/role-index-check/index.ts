import { INDEX_ROLE } from "@sharadox/account-web-library/role-identifier";

/**
 * Whether a Role a screen shows is its Application's Index Role: as the server says (`index`, from
 * `listApplicationRoles`), else, when it doesn't say, by the server's Application's Index Role identifier.
 *
 * @example
 * isIndexRole({ identifier: "platform-index", index: true }); // true
 * isIndexRole({ identifier: "index" }); // true
 */
export function isIndexRole(role: { identifier: string; index?: boolean }): boolean {
  return role.index ?? role.identifier.toLowerCase() === INDEX_ROLE;
}
