import type {
  ApplicationActions,
  ApplicationPartProperties,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationLanguageListProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "setLanguages"> {
  /** The languages it speaks, English first. */
  languages: string[];
}
