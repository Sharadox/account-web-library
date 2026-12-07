import type {
  ApplicationActions,
  ApplicationPartProperties,
  ApplicationIssuedPunishmentView,
  ApplicationRuleView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationIssuedPunishmentListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "issuePunishment" | "liftPunishment"> {
  punishments: ApplicationIssuedPunishmentView[];
  /** Its Rules, to choose the one broken. */
  rules: ApplicationRuleView[];
}
