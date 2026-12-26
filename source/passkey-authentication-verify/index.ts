import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { PasskeyAuthentication } from "@sharadox/account-web-library/passkey-authentication-verify/type";
import { spendPasskeyChallenge } from "@sharadox/account-web-library/passkey-challenge";
import { passkeyUserHandle } from "@sharadox/account-web-library/passkey-registration-start";
import type { PasskeyRelyingParty } from "@sharadox/account-web-library/passkey-relying-party/type";
import {
  AUTHENTICATION_RESPONSE_SHAPE,
  readClientChallenge,
} from "@sharadox/account-web-library/passkey-response-shape";

const REFUSED: PasskeyAuthentication = { verified: false };

/**
 * Verifies a passkey sign-in started by `startPasskeyAuthentication`: spends its challenge (once, within 5 minutes,
 * never a registration's), finds the passkey by its credential, checks the user handle when one comes (it must be
 * the passkey's account's), and verifies the signature with `@simplewebauthn/server` (the relying party, one of its
 * origins, the person verified, a counter that moved on unless the authenticator keeps none). Then it keeps the new
 * counter and gives the account and Authentication Method, which the sign-in goes on with; any refusal is the same
 * `{ verified: false }`. It signs nobody in by itself.
 *
 * @example
 * const proof = await verifyPasskeyAuthentication(server, { relyingParty, response: body.response });
 * if (proof.verified) { // the Authentication Method proved: go on signing in proof.accountId
 * }
 */
export async function verifyPasskeyAuthentication(
  server: AccountServer,
  { relyingParty, response, now = Date.now() }: { relyingParty: PasskeyRelyingParty; response: unknown; now?: number },
): Promise<PasskeyAuthentication> {
  const { database } = server;
  const parsed = AUTHENTICATION_RESPONSE_SHAPE.safeParse(response);
  if (!parsed.success) return REFUSED;
  const answer = parsed.data;
  const challenge = readClientChallenge(answer.response.clientDataJSON);
  if (!challenge || !(await spendPasskeyChallenge(database, { challenge, now }))) return REFUSED;
  const passkey = await database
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
    .leftJoin("passkey_prf", "passkey_prf.passkey_id", "passkey.id")
    .select([
      "passkey.id",
      "passkey.public_key",
      "passkey.sign_count",
      "authentication_method.id as authentication_method_id",
      "authentication_method.account_id",
      "passkey_prf.id as prf",
    ])
    .where("passkey.credential_identifier", "=", answer.id)
    .executeTakeFirst();
  if (!passkey) return REFUSED;
  if (answer.response.userHandle && answer.response.userHandle !== passkeyUserHandle(server.secret, passkey.account_id))
    return REFUSED;
  let newCounter: number;
  try {
    const verified = await verifyAuthenticationResponse({
      response: answer,
      expectedChallenge: challenge,
      expectedOrigin: [...relyingParty.origins],
      expectedRPID: relyingParty.identifier,
      credential: { id: answer.id, publicKey: new Uint8Array(passkey.public_key), counter: Number(passkey.sign_count) },
      requireUserVerification: true,
    });
    if (!verified.verified) return REFUSED;
    newCounter = verified.authenticationInfo.newCounter;
  } catch {
    return REFUSED;
  }
  await database.updateTable("passkey").set({ sign_count: newCounter }).where("id", "=", passkey.id).execute();
  return {
    verified: true,
    accountId: passkey.account_id,
    authenticationMethodId: passkey.authentication_method_id,
    passkeyId: passkey.id,
    prf: passkey.prf !== null,
  };
}
