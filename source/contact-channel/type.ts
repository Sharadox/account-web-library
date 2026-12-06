/** An Authentication Code to deliver to a Contact. */
export interface CodeDelivery {
  /** The Email it goes to (lowercase). */
  address: string;
  code: string;
  /** The reader's language (`en`, `pt-PT`…); channels fall back to English. */
  language: string;
  expiresAt: Date;
}

/** A Communication about the account, sent to each of its Contacts unless the account disabled its identifier. */
export type Notice =
  /** Another Email was added to the account. */
  { kind: "contact-added"; address: string };

/** A Notice to deliver to a Contact. */
export interface NoticeDelivery {
  address: string;
  /** The reader's language; channels fall back to English. */
  language: string;
  notice: Notice;
}

/**
 * How Communications reach a Contact (Email now). Paid channels are capped before `send` is called
 * (protection-web-library's `spendFromCap`).
 */
export interface ContactChannel {
  send(delivery: CodeDelivery): Promise<void>;
  notify(delivery: NoticeDelivery): Promise<void>;
}
