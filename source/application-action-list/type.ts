import type {
  ApplicationActions,
  ApplicationActionView,
  ApplicationPartProperties,
  PagedPartProperties,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationActionListProperties
  extends ApplicationPartProperties, PagedPartProperties, Pick<ApplicationActions, "defineAction" | "deleteAction"> {
  actions: ApplicationActionView[];
}
