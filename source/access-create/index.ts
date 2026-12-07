import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccessCreate, CreatedAccess } from "@sharadox/account-web-library/access-create/type";
import { createAccessToken } from "@sharadox/account-web-library/access-token";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { findKindId } from "@sharadox/account-web-library/kind";
import { wayTables } from "@sharadox/account-web-library/way";

/**
 * Creates an Access, all at once (an Access stored without its specific Authorizations would be allowed more): a
 * random token, of which only the hash is stored, its kind (kept for good), its expiry and its last Authentication as
 * rows of their own when given. Signing in makes a `human` one without specific Authorizations; Create Access makes
 * `artificial-intelligence` or `application` ones, with ways of Actions listed, with or without an expiration. The
 * kind only identifies the Access: Roles and its specific Authorizations decide what it may do. Every Access belongs to exactly one Application and works only there (its
 * specific Authorizations are that Application's). Throws when an Authorization names a way its Action doesn't have.
 *
 * @example
 * const { token } = await createAccess(database, {
 *   kind: "application",
 *   accountId,
 *   applicationId,
 *   authorizations: [{ actionId, way: "read" }],
 * });
 */
export function createAccess(
  database: Kysely<AccountDatabase>,
  {
    kind,
    accountId,
    expiresAt = null,
    authorizations = [],
    applicationId,
    authenticatedAt = null,
    now = Date.now(),
  }: AccessCreate,
): Promise<CreatedAccess> {
  const { token, hash } = createAccessToken();
  return inTransaction(database, async (transaction) => {
    const kindId = await findKindId(transaction, "access_kind", kind);
    if (!kindId) throw new Error(`${kind} is no kind of Access`);
    const access = await transaction
      .insertInto("access")
      .values({
        account_id: accountId,
        token_hash: hash,
        created_at: new Date(now),
        application_id: applicationId,
        access_kind_id: kindId,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (expiresAt)
      await transaction.insertInto("access_expiry").values({ access_id: access.id, expires_at: expiresAt }).execute();
    if (authenticatedAt)
      await transaction
        .insertInto("access_authentication")
        .values({ access_id: access.id, authenticated_at: authenticatedAt })
        .execute();
    for (const { actionId, way } of authorizations) {
      const tables = wayTables(way);
      const actionWay = await transaction
        .selectFrom(tables.action)
        .select("id")
        .where("action_id", "=", actionId)
        .executeTakeFirst();
      if (!actionWay) throw new Error(`the Action has no ${way} way`);
      await transaction
        .insertInto(tables.accessAction)
        .values({ access_id: access.id, [tables.actionColumn]: actionWay.id } as {
          access_id: string;
          action_create_id: string;
        })
        .onConflict((conflict) => conflict.columns(["access_id", tables.actionColumn]).doNothing())
        .execute();
    }
    return { accessId: access.id, token };
  });
}
