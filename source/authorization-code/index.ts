import type { Kysely } from "kysely";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AuthorizationCodeOptions } from "@sharadox/account-web-library/authorization-code/type";
import { createSessionToken } from "@sharadox/account-web-library/session-token";

/** How long a client has to exchange a code. */
const CODE_SECONDS = 60;

/**
 * Once a person is signed in (and agreed, when the client must ask): a grant for the client, and the single-use code
 * it exchanges for tokens within 60 seconds. Only the code's hash is stored.
 *
 * @example
 * const { code } = await issueAuthorizationCode(database, { clientId, accountId, ...request });
 */
export async function issueAuthorizationCode(
  database: Kysely<AccountDatabase>,
  {
    clientId,
    accountId,
    sessionId,
    signedInAt,
    scope,
    redirectAddress,
    codeChallenge,
    nonce,
    now = Date.now(),
  }: AuthorizationCodeOptions,
): Promise<{ code: string; grantId: string }> {
  const { token: code, hash } = createSessionToken();
  const grantId = uuidVersion7({ now });
  await database.transaction().execute(async (transaction) => {
    await transaction
      .insertInto("client_grant")
      .values({
        id: grantId,
        client_id: clientId,
        account_id: accountId,
        session_id: sessionId,
        scope,
        signed_in_at: signedInAt,
        created_at: new Date(now),
      })
      .execute();
    await transaction
      .insertInto("authorization_code")
      .values({
        id: uuidVersion7({ now }),
        grant_id: grantId,
        code_hash: hash,
        redirect_address: redirectAddress,
        code_challenge: codeChallenge,
        nonce,
        created_at: new Date(now),
        expires_at: new Date(now + CODE_SECONDS * 1000),
      })
      .execute();
  });
  return { code, grantId };
}
