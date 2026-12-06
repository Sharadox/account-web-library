import { addressGroup } from "@sharadox/protection-web-library/address-group";
import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import { accountLimits } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";

/**
 * Takes one typed code (an Authentication Code or an Authenticator Application's) from the address group's
 * allowance (`verificationsPerAddress`), before checking it: guessing stays hopeless.
 *
 * @example
 * const limit = await limitVerification(server, { clientAddress });
 * if (!limit.allowed) return { reason: "rate-limit", retryAfterSeconds: limit.retryAfterSeconds };
 */
export async function limitVerification(
  server: AccountServer,
  { clientAddress, now = Date.now() }: { clientAddress: string; now?: number },
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const { allowed, retryAfterSeconds } = await limitRate(
    server.database,
    [{ key: `verification:${addressGroup(clientAddress)}`, rule: accountLimits(server).verificationsPerAddress }],
    { secret: deriveSecret(server.secret, "rate-limit"), now },
  );
  return { allowed, retryAfterSeconds };
}
