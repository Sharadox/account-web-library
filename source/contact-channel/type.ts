/** An Authentication Code to deliver to a Contact. */
export interface CodeDelivery {
  /** The Email it goes to (lowercase). */
  address: string;
  code: string;
  /** The reader's language (`en`, `pt`…: the account's, see `contactLanguage`); channels fall back to English. */
  language: string;
  expiresAt: Date;
}

/** What a Communication sent to a Contact says, by the Communication's identifier (`kind`). */
export type CommunicationContent =
  /** Another Email was added to the account. */
  | { kind: "contact-added"; address: string }
  /** The account will be deleted for inactivity in `monthsLeft` months, on `deletionOn` (`yyyy-mm-dd`, UTC), unless it signs in. */
  | { kind: "inactivity-warning"; monthsLeft: number; deletionOn: string }
  /** An Application (by identifier) gave the account a Ban for breaking one of its Rules, until `endsOn` (`yyyy-mm-dd`, UTC; null: permanent). */
  | { kind: "punishment-issued"; application: string; rule: string; endsOn: string | null }
  /** An Application decided the account's Punishment Review: the Punishment upheld or lifted. */
  | { kind: "punishment-review-decided"; application: string; outcome: "upheld" | "lifted" }
  | { kind: "punishment-lifted"; application: string };

/** A Communication to deliver to one Contact. */
export interface CommunicationDelivery {
  address: string;
  /** The reader's language (the account's, see `accountLanguage`); channels fall back to English. */
  language: string;
  content: CommunicationContent;
  /**
   * The ticket (`sealCommunicationDisabling`) of the link that turns this Communication off for this Contact; none
   * for a required one.
   */
  disablingTicket?: string;
}

/**
 * How Communications reach a Contact (Email now). Paid channels are capped before `send` is called
 * (protection-web-library's `spendFromCap`).
 */
export interface ContactChannel {
  send(delivery: CodeDelivery): Promise<void>;
  communicate(delivery: CommunicationDelivery): Promise<void>;
}
