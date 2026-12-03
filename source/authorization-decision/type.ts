import type { SignedInAccount } from "@sharadox/account-web-library/browser-session-read/type";

export interface AuthorizationSituation {
  /** The accounts signed in on this browser, in the order they signed in. */
  accounts: SignedInAccount[];
  /** The one in use. */
  currentId?: string | undefined;
  /** The one the person picked for this request. */
  chosenId?: string | undefined;
  /** When this request began (milliseconds since 1970), to know a sign-in made for it. */
  startedAt?: number | undefined;
  /** Whether the person agreed to this exact request. Only ever from a signed form of ours. */
  approved?: boolean;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

export type AuthorizationDecision =
  | { step: "grant" | "consent"; account: SignedInAccount }
  | { step: "sign-in" | "select-account" }
  | { step: "refuse"; error: "login_required" | "consent_required" };

export type AuthorizationAnswer = { address: string; state: string | null; issuer: string } & (
  { code: string } | { error: string }
);
