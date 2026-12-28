import { addressGroup } from "@sharadox/protection-web-library/address-group";
import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import type { RateLimitResult } from "@sharadox/protection-web-library/rate-limit/type";
import { accountLimits } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";

/**
 * Takes one request from an Application's address group (an IPv4 address, an IPv6 /64) under the server's
 * `applicationRequestsPerAddress` limit, before exchanging codes or reading Accesses.
 *
 * @example
 * const limit = await limitApplicationRequest(server, { clientAddress });
 * if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);
 */
export function limitApplicationRequest(
  server: Pick<AccountServer, "database" | "secret" | "limits">,
  { clientAddress, now = Date.now() }: { clientAddress: string; now?: number },
): Promise<RateLimitResult> {
  return limitRate(
    server.database,
    [{ key: `application:${addressGroup(clientAddress)}`, rule: accountLimits(server).applicationRequestsPerAddress }],
    { secret: deriveSecret(server.secret, "rate-limit"), now },
  );
}
