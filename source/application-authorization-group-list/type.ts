import type {
  ApplicationActions,
  ApplicationActionView,
  ApplicationPartProperties,
  AuthorizationGroupView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationAuthorizationGroupListProperties
  extends
    ApplicationPartProperties,
    Pick<
      ApplicationActions,
      | "createAuthorizationGroup"
      | "deleteAuthorizationGroup"
      | "grantAction"
      | "revokeAction"
      | "addMember"
      | "removeMember"
    > {
  authorizationGroups: AuthorizationGroupView[];
  /** Every Action of the Application, for the groups to grant. */
  actions: ApplicationActionView[];
}
