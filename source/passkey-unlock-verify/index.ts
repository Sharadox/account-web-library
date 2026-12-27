import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { verifyPasskeyAuthentication } from "@sharadox/account-web-library/passkey-authentication-verify";

/**
 * Checks the answer to `startPasskeyUnlock` and gives the passkey that answered, when it is the signed-in account's
 * own (its wrap then opens the data with the PRF output the browser kept); `{ verified: false }` for anything else.
 * It signs nobody in.
 *
 * @example
 * const proof = await verifyPasskeyUnlock(server, { accountId: access.accountId, response });
 * if (proof.verified) return { passkeyId: proof.passkeyId };
 */
export async function verifyPasskeyUnlock(
  server: AccountServer,
  { accountId, response, now = Date.now() }: { accountId: string; response: unknown; now?: number },
): Promise<{ verified: true; passkeyId: string } | { verified: false }> {
  if (!server.relyingParty) return { verified: false };
  const proof = await verifyPasskeyAuthentication(server, { relyingParty: server.relyingParty, response, now });
  if (!proof.verified || proof.accountId !== accountId) return { verified: false };
  return { verified: true, passkeyId: proof.passkeyId };
}
