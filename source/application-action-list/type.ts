import type {
  ApplicationActions,
  ApplicationActionView,
  ApplicationPartProperties,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationActionListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "defineAction" | "deleteAction"> {
  actions: ApplicationActionView[];
}
