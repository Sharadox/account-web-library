import { redeemSolution } from "@sharadox/protection-web-library/solution-redemption";
import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";

/**
 * Checks and spends the page's proof of work, the first thing every Authentication step does: true for a solved,
 * unexpired challenge of this server's, used for the first time; false when it is missing, malformed, forged,
 * expired or reused (each challenge counts once).
 *
 * @example
 * if (!(await checkProofOfWork(server, { solution }))) return { status: "refused", reason: "proof" };
 */
export async function checkProofOfWork(
  server: AccountServer,
  { solution, now = Date.now() }: { solution: Solution; now?: number },
): Promise<boolean> {
  const challenge = (solution as Partial<Solution> | null | undefined)?.challenge;
  if (typeof challenge !== "object" || challenge === null) return false;
  const proof = await redeemSolution(server.database, solution, {
    secret: deriveSecret(server.secret, "proof-of-work"),
    now,
  });
  return proof.valid;
}
