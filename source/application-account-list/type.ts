import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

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
  applicationAccounts: Promise<ListedApplicationAccount[]>;
  /** The server action around `deleteApplicationAccount`, by the Application's id. */
  deleteApplicationAccount: (applicationId: string) => Promise<ScreenAnswer>;
}
