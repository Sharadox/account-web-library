/** An account's language: the one it chose (null: none), and the one it is written to in (`language`). */
export interface AccountLanguageReading {
  /** BCP 47 (`pt-PT`), or null when the account never chose one. */
  chosen: string | null;
  /** The chosen one when the server's Application speaks it, else English. */
  language: string;
}

/** What choosing an account's language came to. */
export type AccountLanguageChange = { changed: true } | { changed: false; reason: "language-unsupported" };
