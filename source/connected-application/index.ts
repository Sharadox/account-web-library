import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ConnectedApplication } from "@sharadox/account-web-library/connected-application/type";
import { revokeClientGrant } from "@sharadox/account-web-library/token-grant";

/**
 * The applications and programs that may use the account now, newest first.
 *
 * @example
 * const connected = await listConnectedApplications(database, { accountId });
 */
export async function listConnectedApplications(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<ConnectedApplication[]> {
  const rows = await database
    .selectFrom("client_grant")
    .innerJoin("client", "client.id", "client_grant.client_id")
    .select([
      "client_grant.id",
      "client_grant.scope",
      "client_grant.session_id",
      "client_grant.created_at",
      "client_grant.last_used_at",
      "client.name",
      "client.trusted",
    ])
    .where("client_grant.account_id", "=", accountId)
    .where("client_grant.revoked_at", "is", null)
    .orderBy("client_grant.id", "desc")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    client: { name: row.name, trusted: row.trusted },
    scope: row.scope,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    endsWithSignIn: row.session_id !== null,
  }));
}

/**
 * Takes back what an application may do with the account: it stops at once.
 *
 * @example
 * await disconnectApplication(database, { accountId, grantId });
 */
export async function disconnectApplication(
  database: Kysely<AccountDatabase>,
  { accountId, grantId, now = Date.now() }: { accountId: string; grantId: string; now?: number },
): Promise<{ disconnected: boolean }> {
  return database.transaction().execute(async (transaction) => {
    const grant = await transaction
      .selectFrom("client_grant")
      .select("id")
      .where("id", "=", grantId)
      .where("account_id", "=", accountId)
      .where("revoked_at", "is", null)
      .forUpdate()
      .executeTakeFirst();
    if (!grant) return { disconnected: false };
    await revokeClientGrant(transaction, { grantId, accountId, reason: "owner", now });
    return { disconnected: true };
  });
}
