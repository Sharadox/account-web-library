import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountClaims } from "@sharadox/account-web-library/account-claim";
import type { IdentityTokenOptions } from "@sharadox/account-web-library/identity-token/type";
import { createSignedToken } from "@sharadox/account-web-library/signed-token";
import { currentSigningKey } from "@sharadox/account-web-library/signing-key";

const TOKEN_SECONDS = 600;

/**
 * The OpenID Connect ID token: who signed in, when, and for which client, signed for 10 minutes. It proves a sign-in
 * and opens nothing.
 *
 * @example
 * const idToken = await createIdentityToken(database, { secret, issuer, clientKey: "platform", ...granted });
 */
export async function createIdentityToken(
  database: Kysely<AccountDatabase>,
  { secret, issuer, clientKey, accountId, sessionId, signedInAt, nonce, scope, now = Date.now() }: IdentityTokenOptions,
): Promise<string> {
  const claims = await accountClaims(database, { accountId, scope });
  if (!claims) throw new Error("no account to make an ID token for");
  const seconds = Math.floor(now / 1000);
  return createSignedToken(
    {
      ...claims,
      iss: issuer,
      aud: clientKey,
      iat: seconds,
      exp: seconds + TOKEN_SECONDS,
      ...(signedInAt ? { auth_time: Math.floor(signedInAt.getTime() / 1000) } : {}),
      ...(nonce === null ? {} : { nonce }),
      ...(sessionId ? { sid: sessionId } : {}),
    },
    { ...(await currentSigningKey(database, { secret, now })), type: "JWT" },
  );
}
