import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";

export interface AuthorizationGroupListProperties {
  locale: AccountLocale;
  /** The account's Authorization Groups, by keys, on their way (`listAccountAuthorizationGroups`). */
  groups: Promise<{ applicationKey: string; groupKey: string }[]>;
  /** The words of the Applications and their groups' keys (`"<application>"`, `"<application>.<group>"`). */
  words: KeyWords;
}
