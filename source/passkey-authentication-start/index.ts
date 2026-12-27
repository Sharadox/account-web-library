import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { addressGroup } from "@sharadox/protection-web-library/address-group";
import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import { accountLimits } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { PasskeyAuthenticationStart } from "@sharadox/account-web-library/passkey-authentication-start/type";
import { createPasskeyChallenge } from "@sharadox/account-web-library/passkey-challenge";
import type { PasskeyRelyingParty } from "@sharadox/account-web-library/passkey-relying-party/type";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";

/**
 * The options of a passkey sign-in, before anyone knows the account: any discoverable passkey of the relying party
 * (`allowCredentials` empty), the person verified; or, with `credentialIdentifiers`, only those passkeys (a known
 * account's method being proven). Its challenge is kept, by its hash, for 5 minutes. Each address
 * group (an IPv4 address, an IPv6 /64) may start only so many (the server's `passkeyAuthenticationsPerAddress` limit), as
 * each one stores a challenge. The PRF input is added in the browser (`passkey-browser`), as JSON can't carry its bytes.
 *
 * @example
 * const started = await startPasskeyAuthentication(server, { relyingParty, clientAddress });
 * if (!started.started) return tooManyRequests(started.retryAfterSeconds);
 */
export async function startPasskeyAuthentication(
  server: AccountServer,
  {
    relyingParty,
    clientAddress,
    credentialIdentifiers = [],
    now = Date.now(),
  }: {
    relyingParty: PasskeyRelyingParty;
    clientAddress: string;
    /** The only passkeys that may answer (base64url credential ids); none: any discoverable one. */
    credentialIdentifiers?: readonly string[];
    now?: number;
  },
): Promise<PasskeyAuthenticationStart> {
  const limit = await limitRate(
    server.database,
    [
      {
        key: `passkey-authentication:${addressGroup(clientAddress)}`,
        rule: accountLimits(server).passkeyAuthenticationsPerAddress,
      },
    ],
    { secret: deriveSecret(server.secret, "rate-limit"), now },
  );
  if (!limit.allowed) return { started: false, reason: "rate-limit", retryAfterSeconds: limit.retryAfterSeconds };
  const { challenge } = await createPasskeyChallenge(server.database, { now });
  const options = await generateAuthenticationOptions({
    rpID: relyingParty.identifier,
    challenge: new Uint8Array(Buffer.from(challenge, "base64url")),
    userVerification: "required",
    allowCredentials: credentialIdentifiers.map((id) => ({ id })),
  });
  return { started: true, options };
}
