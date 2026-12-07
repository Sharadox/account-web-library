import type { AccountCreateResult } from "@sharadox/account-web-library/account-create/type";

/** The account created and signed in, or why not. */
export type AuthenticationAccountCreate =
  | { status: "created"; accountId: string; accessId: string; token: string; expiresAt: Date | null }
  | {
      status: "refused";
      reason: "proof" | "ticket" | "incomplete" | Exclude<AccountCreateResult, { created: true }>["reason"];
    };
