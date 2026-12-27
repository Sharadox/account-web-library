import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** The sign-in screen's first view: how to sign in, by Identifier or by Email. */
export interface AuthenticationScreenFallbackProperties {
  locale: AccountLocale;
  /**
   * Called with the way picked. Without it (the screen's `Suspense` fallback) both buttons are disabled: the view
   * holds the screen's place and size, and accepts nothing until the screen arrives.
   */
  onPick?: (by: "identifier" | "email") => void;
}
