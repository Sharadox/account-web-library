import type {
  ApplicationActions,
  ApplicationPartProperties,
  ApplicationPunishmentView,
  ApplicationRuleView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationRuleListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "defineRule" | "deleteRule"> {
  rules: ApplicationRuleView[];
  /** The Application's Punishments, for the Rules to carry. */
  punishments: ApplicationPunishmentView[];
}
