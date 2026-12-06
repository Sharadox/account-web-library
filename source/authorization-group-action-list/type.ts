import type {
  ApplicationActions,
  ApplicationActionView,
  ApplicationPartProperties,
} from "@sharadox/account-web-library/application-list/type";

export interface AuthorizationGroupActionListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "grantAction" | "revokeAction"> {
  /** The Authorization Group's key. */
  groupKey: string;
  /** Every Action of the Application. */
  actions: ApplicationActionView[];
  /** The keys of the Actions the group grants now. */
  grantedActionKeys: string[];
}
