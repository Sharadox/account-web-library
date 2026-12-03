import type { MenuAccount } from "@sharadox/account-web-library/account-menu/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

export interface SignOutScreenProperties {
  locale: AccountLocale;
  /** The application that sent the person here; null when none did. */
  from: string | null;
  /** The accounts signed in on this browser. */
  accounts: readonly MenuAccount[];
  /** Where staying signed in leads. */
  stayHref: string;
  /** The server action that signs out the form's `account`, or every account when it's empty. */
  signOut: (form: FormData) => Promise<void>;
}
