import type { ReactNode } from "react";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

export interface CodeDialogProperties {
  locale: AccountLocale;
  open: boolean;
  onClose: () => void;
  title: string;
  /** Where the code is, what it's for. */
  text: ReactNode;
  /** Checks the code: an error to show, or null when it passed (the caller then closes or moves on). */
  onSubmit: (code: string) => Promise<string | null>;
  /** When the code expires (an ISO date): counted down; once passed, only a new code or Cancel are left. */
  expiresAt?: string;
  /** When a new code may be sent (an ISO date): "Send a New Code" counts down to it. */
  resendAt?: string;
  /** Sends a new code (emailed codes): an error to show, or null (the caller then gives the new `expiresAt`, `resendAt`). */
  onResend?: () => Promise<string | null>;
}
