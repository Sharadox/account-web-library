import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead } from "@sharadox/account-web-library/paged-list/type";

/** One of the account's Application Accounts, as the list shows it (`listApplicationAccounts`, dates as ISO strings). */
export interface ListedApplicationAccount {
  applicationId: string;
  identifier: string;
  createdAt: string;
  hosting: boolean;
  owned: boolean;
}

export interface ApplicationAccountListProperties {
  locale: AccountLocale;
  /** The account's Application Accounts, on their way. */
  applicationAccounts: Promise<Page<ListedApplicationAccount>>;
  /** Reads the next page (a server action around `listApplicationAccounts`), as the list's end scrolls near. */
  readApplicationAccountPage: PageRead<ListedApplicationAccount>;
  /** The server action around `deleteApplicationAccount`, by the Application's id. */
  deleteApplicationAccount: (applicationId: string) => Promise<ScreenAnswer>;
}
