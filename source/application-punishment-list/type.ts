import type {
  ApplicationActions,
  ApplicationPartProperties,
  PagedPartProperties,
  ApplicationPunishmentView,
  RoleView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationPunishmentListProperties
  extends
    ApplicationPartProperties,
    PagedPartProperties,
    Pick<ApplicationActions, "createPunishment" | "deletePunishment" | "addPunishmentRole" | "removePunishmentRole"> {
  punishments: ApplicationPunishmentView[];
  /** The Application's Roles, for the Punishments to give. */
  roles: RoleView[];
}
