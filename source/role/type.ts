import type { Way } from "@sharadox/account-web-library/way/type";

/** The owner of an Application acting on it. */
export interface ApplicationActor {
  actorAccountId: string;
  applicationId: string;
}

/** What a Role's link to a way of an Action is: it allows it, or it forbids it (a Prohibition beats any Permission). */
export type Effect = "permission" | "prohibition";

/**
 * What creating a Role came to (`index`: the Index Role is made with the Application; `defined-identifier-taken`: a
 * Role of any Application has the identifier, which is unique across all of them).
 */
export type RoleCreate =
  | { created: true; roleId: string }
  | { created: false; reason: "owner" | "defined-identifier-invalid" | "defined-identifier-taken" | "index" };

/** What deleting a Role came to (`index`: the Index Role goes only with its Application; `entry`: nor does its entry Role). */
export type RoleDelete = { deleted: true } | { deleted: false; reason: "owner" | "none" | "index" | "entry" };

/** What linking a Role to a way came to (`none`: no such Role, Action or way of it). */
export type RoleActionSet = { set: true } | { set: false; reason: "owner" | "none" };

/** What deleting a Role's link to a way came to. */
export type RoleActionDelete = { deleted: true } | { deleted: false; reason: "owner" | "none" };

/** What giving an account a Role by hand came to. */
export type AccountRoleAdd = { added: true } | { added: false; reason: "owner" | "none" };

/** What taking a Role given by hand from an account came to. */
export type AccountRoleRemove = { removed: true } | { removed: false; reason: "owner" | "none" };

/** One of the Roles given to an account by hand, by identifiers (the words come from internationalization). */
export interface AccountRole {
  applicationIdentifier: string;
  roleIdentifier: string;
}

/** A Role's link to a way of an Action. */
export interface RoleAction {
  actionIdentifier: string;
  way: Way;
  effect: Effect;
}

/** An Application's Role, with its links to ways and how many accounts were given it by hand. */
export interface ApplicationRole {
  id: string;
  identifier: string;
  /** It is the Application's Index Role (which every account using it is given). */
  index: boolean;
  actions: RoleAction[];
  memberCount: number;
}

/** An account given a Role by hand: its id, Name and Identifier (without the `@`). */
export interface RoleMember {
  accountId: string;
  name: string;
  identifier: string;
}
