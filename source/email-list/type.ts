import type { Challenge, Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer, ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";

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
  emails: Promise<ListedEmail[]>;
  /** The server action around `issueChallenge` (each code sent needs a proof of work, solved invisibly). */
  challenge: () => Promise<Challenge>;
  /** The server action around `requestContactAddition`: sends a code to the new Email. */
  requestEmail: (input: { address: string; solution: Solution }) => Promise<EmailCodeSent | ScreenRefusal>;
  /** The server action around `confirmContactAddition`. */
  confirmEmail: (input: { contactId: string; code: string; required: boolean }) => Promise<ScreenAnswer>;
  /** The server action around `removeContact` (never the last Email: refused with `last`). */
  removeEmail: (contactId: string) => Promise<ScreenAnswer>;
  /** The server action around `setAuthenticationMethodRequired`. */
  setRequired: (input: { authenticationMethodId: string; required: boolean }) => Promise<ScreenAnswer>;
}
