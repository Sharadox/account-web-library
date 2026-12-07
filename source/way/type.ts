/** A way an Action is done: create, read, write (change) or delete. */
export type Way = "create" | "read" | "write" | "delete";

/**
 * The tables of one way, named as for `create`: every way's tables have the same shape, so code written once works
 * for any way (`wayTables` gives the real names).
 */
export interface WayTables {
  action: "action_create";
  actionColumn: "action_create_id";
  authenticationRequired: "authentication_required_action_create";
  roleAction: "role_action_create";
  roleActionColumn: "role_action_create_id";
  permission: "role_action_create_permission";
  prohibition: "role_action_create_prohibition";
  accessAction: "access_action_create";
}
