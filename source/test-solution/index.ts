import { solveChallenge } from "@sharadox/protection-web-library/proof-of-work-solver";
import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { issueChallenge } from "@sharadox/account-web-library/challenge-issue";

/**
 * For tests: a solved proof of work for the server (keep its difficulty low, as `createTestServer` does).
 *
 * @example
 * const solution = await createTestSolution(server);
 */
export async function createTestSolution(
  server: Pick<AccountServer, "secret" | "limits">,
  now = Date.now(),
): Promise<Solution> {
  const challenge = issueChallenge(server as AccountServer, { now });
  return { challenge, nonce: await solveChallenge(challenge) };
}
