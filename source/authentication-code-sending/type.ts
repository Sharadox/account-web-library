import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";

/** What sending an Authentication Code needs. */
export interface AuthenticationCodeSending {
  contactId: string;
  /** The Contact's Email. */
  address: string;
  /**
   * The language the person is using (BCP 47), for a Contact without an account; a Contact of an account is written
   * to in the account's language (`contactLanguage`), and English is used when the Application doesn't speak it.
   */
  language?: string;
  /** The visitor's IP address (for the address group's limit). */
  clientAddress: string;
  /** The page's solved proof of work. */
  solution: Solution;
  now?: number;
}

/** Why a code wasn't sent. `too-soon` and `rate-limit` say when to try again. */
export type CodeSendingRefusal =
  | { status: "refused"; reason: "proof" | "unavailable" }
  | { status: "refused"; reason: "too-soon" | "rate-limit"; retryAfterSeconds: number; resendAt: Date };

/** A code on its way: `deliver` sends it (after answering), with the times the page counts down to. */
export type AuthenticationCodeSendingResult =
  { status: "sent"; expiresAt: Date; resendAt: Date; deliver: () => Promise<void> } | CodeSendingRefusal;

/** Whether sending to a subject may go ahead. */
export type CodeSendingLimit =
  { allowed: true } | { allowed: false; reason: "too-soon" | "rate-limit"; retryAfterSeconds: number };
