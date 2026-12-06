import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { activityDay, recordActivity } from "@sharadox/account-web-library/account-activity";
import { hashAccessToken } from "@sharadox/account-web-library/access-token";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";

/**
 * The Access a token gives in an Application, if it exists, hasn't expired and belongs to that Application; undefined
 * otherwise. An Access works only in its own Application (every path of one site is the same Application): a token
 * from another Application is no Access here, whether it comes from a cookie, a Bearer header or introspection. Using
 * an Access is activity: the first read of the day records it (`recordActivity`), the others only read.
 *
 * @example
 * const access = await readAccess(database, {
 *   token: (await cookies()).get("__Host-access")?.value ?? "",
 *   applicationIdentifier: server.application.identifier,
 * });
 */
export async function readAccess(
  database: Kysely<AccountDatabase>,
  { token, applicationIdentifier, now = Date.now() }: { token: string; applicationIdentifier: string; now?: number },
): Promise<Access | undefined> {
  if (!token) return undefined;
  const row = await database
    .selectFrom("access")
    .innerJoin("application", "application.id", "access.application_id")
    .leftJoin("account_activity", "account_activity.account_id", "access.account_id")
    .select(sql<boolean>`coalesce(account_activity.active_on >= ${activityDay(now)}::date, false)`.as("active_today"))
    .select([
      "access.id",
      "access.account_id",
      "access.created_at",
      "access.expires_at",
      "access.authenticated_at",
      "access.application_id",
    ])
    .where("access.token_hash", "=", hashAccessToken(token))
    .where(identifierIs("application.identifier", applicationIdentifier))
    .where((expression) =>
      expression.or([expression("access.expires_at", "is", null), expression("access.expires_at", ">", new Date(now))]),
    )
    .executeTakeFirst();
  if (!row) return undefined;
  if (!row.active_today) await recordActivity(database, { accountId: row.account_id, now });
  const actions = await database
    .selectFrom("access_action")
    .select("action_id")
    .where("access_id", "=", row.id)
    .execute();
  return {
    id: row.id,
    accountId: row.account_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    authenticatedAt: row.authenticated_at,
    actionIds: actions.map(({ action_id }) => action_id),
    applicationId: row.application_id,
  };
}
