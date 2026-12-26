import type {
  ApplicationActions,
  ApplicationActionView,
  ApplicationPageReads,
  ApplicationPartProperties,
  PagedPartProperties,
  RoleView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationRoleListProperties
  extends
    ApplicationPartProperties,
    PagedPartProperties,
    Pick<
      ApplicationActions,
      "createRole" | "deleteRole" | "setRoleAction" | "deleteRoleAction" | "addAccountRole" | "removeAccountRole"
    >,
    Pick<ApplicationPageReads, "readRoleMemberPage"> {
  roles: RoleView[];
  /** Every Action of the Application, with its ways, for the Roles to permit or prohibit. */
  actions: ApplicationActionView[];
}
