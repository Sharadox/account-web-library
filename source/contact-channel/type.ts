import type { DeclaredCommunicationContent } from "@sharadox/account-web-library/declared-communication/type";

/** An Authentication Code to deliver to a Contact. */
export interface CodeDelivery {
  /** The Email it goes to (lowercase). */
  address: string;
  code: string;
  /** The reader's language (`en`, `pt`…: the account's, see `contactLanguage`); channels fall back to English. */
  language: string;
  expiresAt: Date;
}

/** What a Communication sent to a Contact says, by the Communication's identifier (`type`). */
export type CommunicationContent =
  /** Another Email was added to the account. */
  | { type: "contact-added"; address: string }
  /** The account will be deleted for inactivity in `monthsLeft` months, on `deletionOn` (`yyyy-mm-dd`, UTC), unless it signs in. */
  | { type: "inactivity-warning"; monthsLeft: number; deletionOn: string }
  /** An Application (by identifier) gave the account a Ban for breaking one of its Rules, until `endsOn` (`yyyy-mm-dd`, UTC; null: permanent). */
  | { type: "punishment-issued"; application: string; rule: string; endsOn: string | null }
  /** An Application decided the account's Punishment Review: the Punishment upheld or lifted. */
  | { type: "punishment-review-decided"; application: string; outcome: "upheld" | "lifted" }
  | { type: "punishment-lifted"; application: string };

/** A Communication to deliver to one Contact. */
export interface CommunicationDelivery {
  address: string;
  /** The reader's language (the account's, see `accountLanguage`); channels fall back to English. */
  language: string;
  /** One of the account system's own, or one an Application declared (worded by its `message`). */
  content: CommunicationContent | DeclaredCommunicationContent;
  /**
   * The ticket (`sealCommunicationDisable`) of the link that turns this Communication off for this Contact; none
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
