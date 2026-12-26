/** An account's language: the one it has (English until it chooses another), and the one it is written to in (`language`). */
export interface AccountLanguageReading {
  /** BCP 47 (`pt`): English until the account chooses another. */
  chosen: string;
  /** The chosen one when the server's Application speaks it, else English. */
  language: string;
}

/** What choosing an account's language came to. */
export type AccountLanguageSet = { changed: true } | { changed: false; reason: "language-unsupported" };
