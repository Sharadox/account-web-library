import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { AccountRole } from "@sharadox/account-web-library/role/type";

export interface RoleListProperties {
  locale: AccountLocale;
  /** The Roles given to the account by hand, by identifiers, on their way (`listAccountRoles`). */
  roles: Promise<AccountRole[]>;
  /** The words of the Applications and their Roles' identifiers (`"<application>"`, `"<application>.<role>"`). */
  words: IdentifierWords;
}
