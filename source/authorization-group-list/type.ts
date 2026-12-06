import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";

export interface AuthorizationGroupListProperties {
  locale: AccountLocale;
  /** The account's Authorization Groups, by identifiers, on their way (`listAccountAuthorizationGroups`). */
  groups: Promise<{ applicationIdentifier: string; groupIdentifier: string }[]>;
  /** The words of the Applications and their groups' identifiers (`"<application>"`, `"<application>.<group>"`). */
  words: IdentifierWords;
}
