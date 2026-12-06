import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccessCreation, CreatedAccess } from "@sharadox/account-web-library/access-creation/type";
import { createAccessToken } from "@sharadox/account-web-library/access-token";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";

/**
 * Creates an Access, all at once (an Access stored without its specific Authorizations would be allowed more): a
 * random token, of which only the hash is stored. Signing in makes one without specific Authorizations; Account
 * Settings may make more, with Actions listed, with or without an expiration. Every Access belongs to exactly one
 * Application and works only there (its specific Authorizations are that Application's Actions).
 *
 * @example
 * const { token } = await createAccess(database, { accountId, applicationId, expiresAt: null });
 */
export function createAccess(
  database: Kysely<AccountDatabase>,
  {
    accountId,
    expiresAt = null,
    actionIds = [],
    applicationId,
    authenticatedAt = null,
    now = Date.now(),
  }: AccessCreation,
): Promise<CreatedAccess> {
  const { token, hash } = createAccessToken();
  return inTransaction(database, async (transaction) => {
    const access = await transaction
      .insertInto("access")
      .values({
        account_id: accountId,
        token_hash: hash,
        created_at: new Date(now),
        expires_at: expiresAt,
        authenticated_at: authenticatedAt,
        application_id: applicationId,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (actionIds.length > 0)
      await transaction
        .insertInto("access_action")
        .values(actionIds.map((actionId) => ({ access_id: access.id, action_id: actionId })))
        .execute();
    return { accessId: access.id, token };
  });
}
