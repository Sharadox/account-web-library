import type { PublicKeyCredentialCreationOptionsJSON, RegistrationResponseJSON } from "@simplewebauthn/browser";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead } from "@sharadox/account-web-library/paged-list/type";
import type { ScreenAnswer, ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";

/** One of the account's passkeys, as the panel shows it (from `listPasskeys`, dates as ISO strings). */
export interface ListedPasskey {
  authenticationMethodId: string;
  passkeyId: string;
  required: boolean;
  /** Whether its authenticator gives PRF, so it can open the account's encrypted data. */
  prf: boolean;
  createdAt: string;
}

export interface PasskeyPanelProperties {
  locale: AccountLocale;
  /** The account's passkeys, on their way. */
  passkeys: Promise<Page<ListedPasskey>>;
  /** Reads the next page (a server action around `listPasskeys`), as the list's end scrolls near. */
  readPasskeyPage: PageRead<ListedPasskey>;
  /** The server action around `startPasskeyRegistration` (with the site's relying party). */
  startPasskeyRegistration: () => Promise<{ options: PublicKeyCredentialCreationOptionsJSON } | ScreenRefusal>;
  /**
   * The server action around `completePasskeyRegistration`, refusing with the reasons `explainRefusal` words
   * (`challenge`, `passkey-invalid`, `passkey-known`).
   */
  completePasskeyRegistration: (input: {
    response: RegistrationResponseJSON;
    required: boolean;
  }) => Promise<ScreenAnswer>;
  /** The server action around `deletePasskey`. */
  deletePasskey: (authenticationMethodId: string) => Promise<ScreenAnswer>;
  /** The server action around `setAuthenticationMethodRequired`. */
  setRequired: (input: { authenticationMethodId: string; required: boolean }) => Promise<ScreenAnswer>;
  /**
   * Called once a passkey is added whose device gave its PRF output at once (32 bytes, kept in memory only and never
   * sent), so the site's end-to-end encryption, when unlocked, can let it open the data.
   */
  onPasskeyAdded?: (prfOutput: Uint8Array) => void;
}
