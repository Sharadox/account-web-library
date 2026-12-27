import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** The sign-in screen's first view: how to sign in, by Identifier or by Email. */
export interface AuthenticationScreenFallbackProperties {
  locale: AccountLocale;
  /**
   * Called with the way picked. Without it (the screen's `Suspense` fallback) both buttons are disabled: the view
   * holds the screen's place and size, and accepts nothing until the screen arrives.
   */
  onPick?: (by: "identifier" | "email") => void;
  /**
   * Whether the site signs in with passkeys too (`AuthenticationScreen`'s `startPasskey`): shows Sign In With a
   * Passkey, so the fallback and the screen are the same size. Pass it to the `Suspense` fallback whenever the screen
   * gets `startPasskey`.
   */
  passkey?: boolean;
  /** Called by Sign In With a Passkey; without it (or without `onPick`) the button is disabled. */
  onPasskey?: () => void;
  /** The passkey ceremony is under way: the button shows its loader. */
  passkeyPending?: boolean;
}
