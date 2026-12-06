/** The owner of an Application acting on it. */
export interface ApplicationActor {
  actorAccountId: string;
  applicationId: string;
}

/** What creating an Authorization Group came to (`index`: the Index group is made with the Application). */
export type AuthorizationGroupCreation =
  | { created: true; authorizationGroupId: string }
  | { created: false; reason: "owner" | "key-invalid" | "key-taken" | "index" };

/** What deleting an Authorization Group came to (`index`: the Index group goes only with its Application). */
export type AuthorizationGroupDeletion = { deleted: true } | { deleted: false; reason: "owner" | "none" | "index" };

/** What granting an Action to a group came to (`none`: no such group or Action). */
export type AuthorizationGroupGrant = { granted: true } | { granted: false; reason: "owner" | "none" };

/** What revoking an Action from a group came to. */
export type AuthorizationGroupRevocation = { revoked: true } | { revoked: false; reason: "owner" | "none" };

/** What adding an account to a group came to. */
export type AuthorizationGroupMemberAddition = { added: true } | { added: false; reason: "owner" | "none" };

/** What removing an account from a group came to. */
export type AuthorizationGroupMemberRemoval = { removed: true } | { removed: false; reason: "owner" | "none" };

/** One of an account's Authorization Groups, by keys (the words come from internationalization). */
export interface AccountAuthorizationGroup {
  applicationKey: string;
  groupKey: string;
}

/** An Application's Authorization Group, with the Actions it grants and how many accounts are in it. */
export interface ApplicationAuthorizationGroup {
  id: string;
  key: string;
  actionKeys: string[];
  memberCount: number;
}
