import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** What the "Not Open Yet" page needs. */
export interface ApplicationClosedProperties {
  locale: AccountLocale;
  /** Account Settings on the account site of the same branch (`https://account.<domain>/<locale>`). */
  accountSettingsHref: string;
  /** The server action that signs out the account in use (none: no Sign Out button). */
  signOut?: (form: FormData) => Promise<void>;
}
