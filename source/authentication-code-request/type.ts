import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AuthenticationView } from "@sharadox/account-web-library/authentication-choice/type";
import type { CodeSendingRefusal } from "@sharadox/account-web-library/authentication-code-sending/type";

/** Asking for a code for one of an Authentication's methods. */
export interface AuthenticationCodeRequest {
  ticket: string;
  reference: string;
  /** The language the person is using (BCP 47), for an Email without an account (see `sendAuthenticationCode`). */
  language?: string;
  clientAddress: string;
  solution: Solution;
  now?: number;
}

/** A code on its way (`deliver` sends it after answering) with the new view, or why not. */
export type AuthenticationCodeRequestResult =
  | { status: "sent"; view: AuthenticationView; expiresAt: Date; resendAt: Date; deliver: () => Promise<void> }
  | { status: "refused"; reason: "ticket" | "method" }
  | CodeSendingRefusal;
