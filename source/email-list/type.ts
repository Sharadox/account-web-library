import type { Challenge, Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer, ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead } from "@sharadox/account-web-library/paged-list/type";

/** One of the account's Emails, as the list shows it (from `listAuthenticationMethods`, dates as ISO strings). */
export interface ListedEmail {
  authenticationMethodId: string;
  contactId: string;
  address: string;
  required: boolean;
  createdAt: string;
}

/** A code on its way to a new Email: what to confirm it with, and its countdowns. */
export interface EmailCodeSent {
  status: "sent";
  contactId: string;
  expiresAt: string;
  resendAt: string;
}

export interface EmailListProperties {
  locale: AccountLocale;
  /** The account's Emails, on their way. */
  emails: Promise<Page<ListedEmail>>;
  /** Reads the next page of Emails (a server action around `listAuthenticationMethods` with `kind: "email"`), as the list's end scrolls near. */
  readEmailPage: PageRead<ListedEmail>;
  /** The server action around `issueChallenge` (each code sent needs a proof of work, solved invisibly). */
  challenge: () => Promise<Challenge>;
  /** The server action around `requestContactAdd`: sends a code to the new Email. */
  requestEmail: (input: { address: string; solution: Solution }) => Promise<EmailCodeSent | ScreenRefusal>;
  /** The server action around `confirmContactAdd`. */
  confirmEmail: (input: { contactId: string; code: string; required: boolean }) => Promise<ScreenAnswer>;
  /** The server action around `removeContact` (never the last Email: refused with `last`). */
  removeEmail: (contactId: string) => Promise<ScreenAnswer>;
  /** The server action around `setAuthenticationMethodRequired`. */
  setRequired: (input: { authenticationMethodId: string; required: boolean }) => Promise<ScreenAnswer>;
}
