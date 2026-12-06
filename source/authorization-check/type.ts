import type { Access } from "@sharadox/account-web-library/access-read/type";

/** The question: may this Access do this Action of this Application now? */
export interface AuthorizationQuestion {
  access: Access;
  applicationIdentifier: string;
  actionIdentifier: string;
  now?: number;
}

/**
 * The answer. `action`: no such Action; `authorization`: the account's groups don't grant it, or the Access is limited
 * to other Actions or to another Application; `ban`: the account is under a Ban; `authentication`: the Action needs an
 * Authentication completed in the last 10 minutes.
 */
export type AuthorizationAnswer =
  { allowed: true } | { allowed: false; reason: "action" | "authorization" | "ban" | "authentication" };
