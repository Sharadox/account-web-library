import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** What the banned page of an application needs. */
export interface ApplicationBannedProperties {
  locale: AccountLocale;
  /** The account site's Punishments on the same branch (`https://account.<domain>/<locale>/punishments`). */
  punishmentsHref: string;
  /** The server action that signs out the account in use (none: no Sign Out button). */
  signOut?: (form: FormData) => Promise<void>;
}
