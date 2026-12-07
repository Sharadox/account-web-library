import type {
  ApplicationActions,
  ApplicationPartProperties,
  PagedPartProperties,
  ApplicationPunishmentView,
  ApplicationRuleView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationRuleListProperties
  extends ApplicationPartProperties, PagedPartProperties, Pick<ApplicationActions, "defineRule" | "deleteRule"> {
  rules: ApplicationRuleView[];
  /** The Application's Punishments, for the Rules to carry. */
  punishments: ApplicationPunishmentView[];
}
