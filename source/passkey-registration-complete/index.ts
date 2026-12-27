import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { passkeyAlgorithms } from "@sharadox/account-web-library/passkey-algorithm";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { spendPasskeyChallenge } from "@sharadox/account-web-library/passkey-challenge";
import type { PasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-complete/type";
import type { PasskeyRelyingParty } from "@sharadox/account-web-library/passkey-relying-party/type";
import { readClientChallenge, REGISTRATION_RESPONSE_SHAPE } from "@sharadox/account-web-library/passkey-response-shape";
import { addPasskeyTransports } from "@sharadox/account-web-library/passkey-transport";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { sql } from "kysely";

/**
 * Completes a passkey registration started by `startPasskeyRegistration`: spends its challenge (once, for this
 * account, within 5 minutes, whatever comes next), verifies the answer with `@simplewebauthn/server` (the relying
 * party, one of its origins, the person verified, one of `passkeyAlgorithms`), then stores the passkey as a Device Authentication Method of the
 * account (Required if asked), with its transports and, when the client reports `prf.enabled`, `passkey_prf`, all in
 * one transaction (the caller's when given one, so its rows record the Application Account of `asActor`). An answer
 * carrying a PRF output is refused: the output must never leave the browser.
 *
 * @example
 * const result = await completePasskeyRegistration(server, { accountId, relyingParty, response: body.response });
 * if (result.added && result.prf) { // wrap the account key with this passkey (addAccountKeyPasskeyWrap)
 * }
 */
export async function completePasskeyRegistration(
  server: AccountServer,
  {
    accountId,
    relyingParty,
    response,
    required = false,
    now = Date.now(),
  }: { accountId: string; relyingParty: PasskeyRelyingParty; response: unknown; required?: boolean; now?: number },
): Promise<PasskeyRegistration> {
  const parsed = REGISTRATION_RESPONSE_SHAPE.safeParse(response);
  if (!parsed.success) return { added: false, reason: "invalid" };
  const answer = parsed.data;
  const challenge = readClientChallenge(answer.response.clientDataJSON);
  if (!challenge || !(await spendPasskeyChallenge(server.database, { challenge, accountId, now })))
    return { added: false, reason: "challenge" };
  let credential;
  try {
    const verified = await verifyRegistrationResponse({
      response: answer,
      expectedChallenge: challenge,
      expectedOrigin: [...relyingParty.origins],
      expectedRPID: relyingParty.identifier,
      requireUserVerification: true,
      supportedAlgorithmIDs: passkeyAlgorithms(),
    });
    // Unverified, it has no registrationInfo: reading it throws, like every other refusal.
    credential = verified.registrationInfo!.credential;
  } catch {
    return { added: false, reason: "invalid" };
  }
  const prf = answer.clientExtensionResults.prf?.enabled === true;
  // In the caller's transaction when there is one (asActor), so its rows record who acted. A credential is registered
  // once, whoever registers it (the unique credential identifier, also between two at once): a savepoint undoes this
  // registration alone, so a caller's transaction goes on.
  return inTransaction(server.database, async (transaction): Promise<PasskeyRegistration> => {
    await sql`savepoint passkey_registration`.execute(transaction);
    try {
      const method = await transaction
        .insertInto("authentication_method")
        .values({ account_id: accountId, created_at: new Date(now) })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (required)
        await transaction
          .insertInto("required_authentication_method")
          .values({ authentication_method_id: method.id })
          .execute();
      const device = await transaction
        .insertInto("device_authentication_method")
        .values({ authentication_method_id: method.id, created_at: new Date(now) })
        .returning("id")
        .executeTakeFirstOrThrow();
      const passkey = await transaction
        .insertInto("passkey")
        .values({
          device_authentication_method_id: device.id,
          credential_identifier: credential.id,
          public_key: credential.publicKey,
          sign_count: credential.counter,
          created_at: new Date(now),
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (prf) await transaction.insertInto("passkey_prf").values({ passkey_id: passkey.id }).execute();
      await addPasskeyTransports(transaction, passkey.id, answer.response.transports ?? []);
      await sql`release savepoint passkey_registration`.execute(transaction);
      return { added: true, authenticationMethodId: method.id, passkeyId: passkey.id, prf };
    } catch (error) {
      if ((error as { constraint?: string }).constraint !== "passkey_credential_identifier_key") throw error;
      await sql`rollback to savepoint passkey_registration`.execute(transaction);
      return { added: false, reason: "known" };
    }
  });
}
