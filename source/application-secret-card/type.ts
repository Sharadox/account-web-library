import type {
  ApplicationActions,
  ApplicationPartProperties,
} from "@sharadox/account-web-library/application-list/type";

export interface ApplicationSecretCardProperties
  extends ApplicationPartProperties, Pick<ApplicationActions, "createSecret" | "removeSecret"> {
  /** Whether the Application has a Secret now (never the Secret itself: only its hash is kept). */
  hasSecret: boolean;
}
