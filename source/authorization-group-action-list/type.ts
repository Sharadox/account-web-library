import type {
  ApplicationActions,
  ApplicationActionView,
  ApplicationPartProperties,
} from "@sharadox/account-web-library/application-list/type";

export interface AuthorizationGroupActionListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "grantAction" | "revokeAction"> {
  /** The Authorization Group's identifier. */
  groupIdentifier: string;
  /** Every Action of the Application. */
  actions: ApplicationActionView[];
  /** The identifiers of the Actions the group grants now. */
  grantedActionKeys: string[];
}
