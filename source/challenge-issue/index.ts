import { createChallenge } from "@sharadox/protection-web-library/proof-of-work";
import type { Challenge } from "@sharadox/protection-web-library/proof-of-work/type";
import { accountLimits } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { CHALLENGE_LIFETIME_SECONDS } from "@sharadox/account-web-library/challenge-lifetime";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";

/**
 * A proof-of-work challenge for the sign-in form, at the server's difficulty: the browser solves it in the
 * background (`useSolutions`) and sends a solution with every Authentication step. Each counts once and lasts
 * `CHALLENGE_LIFETIME_SECONDS`.
 *
 * @example
 * const challenge = issueChallenge(server); // give it to the page
 */
export function issueChallenge(server: AccountServer, { now = Date.now() }: { now?: number } = {}): Challenge {
  return createChallenge({
    secret: deriveSecret(server.secret, "proof-of-work"),
    difficulty: accountLimits(server).difficulty,
    now,
    lifetimeSeconds: CHALLENGE_LIFETIME_SECONDS,
  });
}
