import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { CodeSendingRefusal } from "@sharadox/account-web-library/authentication-code-sending/type";

/** Asking to add an Email to an account. */
export interface ContactAdditionRequest {
  accountId: string;
  address: string;
  language: string;
  clientAddress: string;
  solution: Solution;
  now?: number;
}

/** A code on its way to the new Email (the Contact to confirm with), or why not. */
export type ContactAdditionRequestResult =
  | { status: "sent"; contactId: string; expiresAt: Date; resendAt: Date; deliver: () => Promise<void> }
  | { status: "refused"; reason: "address" | "already" }
  | CodeSendingRefusal;

/** Confirming the new Email with its code. */
export interface ContactAdditionConfirmation {
  accountId: string;
  contactId: string;
  code: string;
  /** Whether it becomes a Required method. */
  required?: boolean;
  /** The language the notices to the account's other Emails are written in. */
  language: string;
  clientAddress: string;
  now?: number;
}

/** The Email added (`deliver` tells the account's other Emails), or why not. */
export type ContactAdditionResult =
  | { added: true; authenticationMethodId: string; deliver: () => Promise<void> }
  | { added: false; reason: "incorrect" | "none" | "taken" }
  | { added: false; reason: "rate-limit"; retryAfterSeconds: number };
