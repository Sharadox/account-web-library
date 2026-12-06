import type {
  ApplicationActions,
  ApplicationPartProperties,
  ApplicationRuleView,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationRuleListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "defineRule" | "deleteRule"> {
  rules: ApplicationRuleView[];
}
