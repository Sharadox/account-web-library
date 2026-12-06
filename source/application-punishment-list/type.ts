import type {
  ApplicationActions,
  ApplicationPartProperties,
  ApplicationPunishmentView,
  ApplicationRuleView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationPunishmentListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "issuePunishment" | "liftPunishment"> {
  punishments: ApplicationPunishmentView[];
  /** Its Rules, to choose the one broken. */
  rules: ApplicationRuleView[];
}
