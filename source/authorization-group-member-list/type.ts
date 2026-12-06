import type {
  ApplicationActions,
  ApplicationPartProperties,
  AuthorizationGroupMemberView,
} from "@sharadox/account-web-library/application-list/type";

export interface AuthorizationGroupMemberListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "addMember" | "removeMember"> {
  /** The Authorization Group's key. */
  groupKey: string;
  members: AuthorizationGroupMemberView[];
}
