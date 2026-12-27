import type { StoredData } from "@sharadox/account-web-library/account-stored-data/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

export interface StoredDataListProperties {
  locale: AccountLocale;
  /** The Application's name, as people know it ("Sharadox"): who can't read what is End-to-End Encrypted. */
  applicationName: string;
  /** What is stored (default: the account system's own, `ACCOUNT_STORED_DATA`). */
  fields?: readonly StoredData[];
}
