import type {
  ApplicationActions,
  ApplicationPartProperties,
  ApplicationPunishmentView,
  RoleView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationPunishmentListProperties
  extends
    ApplicationPartProperties,
    Pick<ApplicationActions, "createPunishment" | "deletePunishment" | "addPunishmentRole" | "removePunishmentRole"> {
  punishments: ApplicationPunishmentView[];
  /** The Application's Roles, for the Punishments to give. */
  roles: RoleView[];
}
