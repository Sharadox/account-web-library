/** A completed Authentication: signed in (a new Access, its token to keep), or an Action's Access authenticated. */
export type AuthenticationCompletion =
  | { status: "signed-in"; accountId: string; accessId: string; token: string; expiresAt: Date | null }
  | { status: "authenticated"; accessId: string }
  | { status: "refused"; reason: "proof" | "ticket" | "incomplete" | "create-account" };
