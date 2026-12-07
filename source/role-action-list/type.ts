import type {
  ApplicationActions,
  ApplicationActionView,
  ApplicationPartProperties,
} from "@sharadox/account-web-library/application-list/type";
import type { RoleAction } from "@sharadox/account-web-library/role/type";

export interface RoleActionListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "setRoleAction" | "deleteRoleAction"> {
  /** The Role's identifier. */
  roleIdentifier: string;
  /** Every Action of the Application, with its ways. */
  actions: ApplicationActionView[];
  /** The Role's links to ways now, each a Permission or a Prohibition. */
  links: RoleAction[];
}
