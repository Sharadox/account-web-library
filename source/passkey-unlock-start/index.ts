import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { startPasskeyAuthentication } from "@sharadox/account-web-library/passkey-authentication-start";
import type { PasskeyUnlockStart } from "@sharadox/account-web-library/passkey-unlock-start/type";

/**
 * Starts a passkey ceremony for a signed-in account, to open its encrypted data (the PRF output the browser gets) or
 * to let a passkey open it: only the account's own passkeys may answer, or only `passkeyId`. Limited like a passkey
 * sign-in (`passkeyAuthenticationsPerAddress`); then `verifyPasskeyUnlock` says which passkey answered.
 *
 * @example
 * const started = await startPasskeyUnlock(server, { accountId: access.accountId, clientAddress });
 * if (started.status === "started") return started.options; // for authenticateWithPasskey
 */
export async function startPasskeyUnlock(
  server: AccountServer,
  {
    accountId,
    passkeyId,
    clientAddress,
    now = Date.now(),
  }: { accountId: string; passkeyId?: string; clientAddress: string; now?: number },
): Promise<PasskeyUnlockStart> {
  const { relyingParty } = server;
  if (!relyingParty) return { status: "refused", reason: "passkey" };
  let query = server.database
    .selectFrom("passkey")
    .innerJoin(
      "device_authentication_method",
      "device_authentication_method.id",
      "passkey.device_authentication_method_id",
    )
    .innerJoin(
      "authentication_method",
      "authentication_method.id",
      "device_authentication_method.authentication_method_id",
    )
    .select("passkey.credential_identifier")
    .where("authentication_method.account_id", "=", accountId);
  if (passkeyId !== undefined) query = query.where("passkey.id", "=", passkeyId);
  const credentialIdentifiers = (await query.execute()).map(({ credential_identifier }) => credential_identifier);
  if (credentialIdentifiers.length === 0) return { status: "refused", reason: "passkey" };
  const started = await startPasskeyAuthentication(server, { relyingParty, clientAddress, credentialIdentifiers, now });
  if (!started.started)
    return { status: "refused", reason: "rate-limit", retryAfterSeconds: started.retryAfterSeconds };
  return { status: "started", options: started.options };
}
