import type {
  ApplicationActions,
  ApplicationPartProperties,
  RoleMemberView,
} from "@sharadox/account-web-library/application-list/type";

export interface RoleMemberListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "addAccountRole" | "removeAccountRole"> {
  /** The Role's identifier. */
  roleIdentifier: string;
  members: RoleMemberView[];
}
