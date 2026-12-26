import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { AccountRole } from "@sharadox/account-web-library/role/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead } from "@sharadox/account-web-library/paged-list/type";

export interface RoleListProperties {
  locale: AccountLocale;
  /** The Roles given to the account by hand, by identifiers, on their way (`listAccountRoles`). */
  roles: Promise<Page<AccountRole>>;
  /** Reads the next page (a server action around `listAccountRoles`), as the list's end scrolls near. */
  readAccountRolePage: PageRead<AccountRole>;
  /** The words of the Applications and their Roles' identifiers (`"<application>"`, `"<application>.<role>"`). */
  words: IdentifierWords;
}
