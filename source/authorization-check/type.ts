import type { Access } from "@sharadox/account-web-library/access-read/type";
import type { Way } from "@sharadox/account-web-library/way/type";

/** The question: may this Access do this Action of this Application, in this way, now? */
export interface AuthorizationQuestion {
  access: Access;
  applicationIdentifier: string;
  actionIdentifier: string;
  way: Way;
  now?: number;
}

/** Several questions of one Access about one Application's Actions, asked at once (`mayEach`). */
export interface AuthorizationQuestions {
  access: Access;
  applicationIdentifier: string;
  ways: readonly { actionIdentifier: string; way: Way }[];
  now?: number;
}

/**
 * The answer. `action`: no such Action, or not in that way; `authorization`: the Access is limited to other ways or to
 * another Application, or none of the account's Roles permits it; `prohibition`: one of the account's Roles prohibits
 * it (whatever another permits); `authentication`: the way needs an Authentication completed in the last 10 minutes.
 */
export type AuthorizationAnswer =
  { allowed: true } | { allowed: false; reason: "action" | "authorization" | "prohibition" | "authentication" };
