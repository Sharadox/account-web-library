import type { AuthorizationAnswer } from "@sharadox/account-web-library/authorization-check/type";
import type { Way } from "@sharadox/account-web-library/way/type";

/** What `may` answers for one way of one Action. */
export type WayAnswer = { actionIdentifier: string; way: Way } & AuthorizationAnswer;
