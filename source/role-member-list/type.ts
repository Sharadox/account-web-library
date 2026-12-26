import type { Page } from "@sharadox/account-web-library/page/type";
import type {
  ApplicationActions,
  ApplicationPageReads,
  ApplicationPartProperties,
  RoleMemberView,
} from "@sharadox/account-web-library/application-list/type";

export interface RoleMemberListProperties
  extends
    ApplicationPartProperties,
    Pick<ApplicationActions, "addAccountRole" | "removeAccountRole">,
    Partial<Pick<ApplicationPageReads, "readRoleMemberPage">> {
  /** The Role's identifier. */
  roleIdentifier: string;
  /** The first page of the accounts given it; the next ones come with `readRoleMemberPage` as the list scrolls. */
  members: Page<RoleMemberView>;
}
