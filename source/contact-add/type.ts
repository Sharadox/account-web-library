import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { CodeSendRefusal } from "@sharadox/account-web-library/authentication-code-send/type";

/** Asking to add an Email to an account. */
export interface ContactAddRequest {
  accountId: string;
  address: string;
  clientAddress: string;
  solution: Solution;
  now?: number;
}

/** A code on its way to the new Email (the Contact to confirm with), or why not. */
export type ContactAddRequestResult =
  | { status: "sent"; contactId: string; expiresAt: Date; resendAt: Date; deliver: () => Promise<void> }
  | { status: "refused"; reason: "address" | "already" }
  | CodeSendRefusal;

/** Confirming the new Email with its code. */
export interface ContactAddConfirm {
  accountId: string;
  contactId: string;
  code: string;
  /** Whether it becomes a Required method. */
  required?: boolean;
  clientAddress: string;
  now?: number;
}

/** The Email added (`deliver` tells the account's other Emails), or why not. */
export type ContactAddResult =
  | { added: true; authenticationMethodId: string; deliver: () => Promise<void> }
  | { added: false; reason: "incorrect" | "none" | "taken" }
  | { added: false; reason: "rate-limit"; retryAfterSeconds: number };
