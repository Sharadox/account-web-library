import type { AccountCreationResult } from "@sharadox/account-web-library/account-creation/type";

/** The account created and signed in, or why not. */
export type AuthenticationAccountCreation =
  | { status: "created"; accountId: string; accessId: string; token: string; expiresAt: Date | null }
  | {
      status: "refused";
      reason: "proof" | "ticket" | "incomplete" | Exclude<AccountCreationResult, { created: true }>["reason"];
    };
