import type {
  ApplicationActions,
  ApplicationActionView,
  ApplicationPartProperties,
  RoleView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationRoleListProperties
  extends
    ApplicationPartProperties,
    Pick<
      ApplicationActions,
      "createRole" | "deleteRole" | "setRoleAction" | "deleteRoleAction" | "addAccountRole" | "removeAccountRole"
    > {
  roles: RoleView[];
  /** Every Action of the Application, with its ways, for the Roles to permit or prohibit. */
  actions: ApplicationActionView[];
}
