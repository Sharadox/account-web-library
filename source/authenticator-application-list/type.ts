import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer, ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";

/** One of the account's Authenticator Applications, as the list shows it (dates as ISO strings). */
export interface ListedAuthenticatorApplication {
  authenticationMethodId: string;
  required: boolean;
  createdAt: string;
}

export interface AuthenticatorApplicationListProperties {
  locale: AccountLocale;
  /** The account's Authenticator Applications, on their way. */
  authenticatorApplications: Promise<ListedAuthenticatorApplication[]>;
  /** The server action around `startAuthenticatorApplication`: the ticket, the `otpauth://` address and the key. */
  startAuthenticatorApplication: () => Promise<{ ticket: string; uri: string; secret: string } | ScreenRefusal>;
  /** The server action around `confirmAuthenticatorApplication`. */
  confirmAuthenticatorApplication: (input: {
    ticket: string;
    code: string;
    required: boolean;
  }) => Promise<ScreenAnswer>;
  /** The server action around `removeAuthenticatorApplication`. */
  removeAuthenticatorApplication: (authenticationMethodId: string) => Promise<ScreenAnswer>;
  /** The server action around `setAuthenticationMethodRequired`. */
  setRequired: (input: { authenticationMethodId: string; required: boolean }) => Promise<ScreenAnswer>;
}
