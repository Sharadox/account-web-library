import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { accessTypeOf } from "@sharadox/account-web-library/access-type";
import type { AccessAuthorization } from "@sharadox/account-web-library/access-create/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { activityDay, recordActivity } from "@sharadox/account-web-library/account-activity";
import { hashAccessToken } from "@sharadox/account-web-library/access-token";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { WAYS, wayTables } from "@sharadox/account-web-library/way";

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
    .leftJoin("access_expiry", "access_expiry.access_id", "access.id")
    .leftJoin("access_authentication", "access_authentication.access_id", "access.id")
    .leftJoin("access_no_action", "access_no_action.access_id", "access.id")
    .select(sql<boolean>`coalesce(account_activity.active_on >= ${activityDay(now)}::date, false)`.as("active_today"))
    .select([
      "access.id",
      "access.account_id",
      "access.created_at",
      "access_expiry.expires_at",
      "access_authentication.authenticated_at",
      "access_no_action.id as no_action",
      "access.application_id",
      accessTypeOf("access.id").as("type"),
    ])
    .where("access.token_hash", "=", hashAccessToken(token))
    .where(identifierIs("application.identifier", applicationIdentifier))
    .where((expression) =>
      expression.or([
        expression("access_expiry.expires_at", "is", null),
        expression("access_expiry.expires_at", ">", new Date(now)),
      ]),
    )
    .executeTakeFirst();
  if (!row) return undefined;
  if (!row.active_today) await recordActivity(database, { accountId: row.account_id, now });
  return {
    id: row.id,
    accountId: row.account_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    authenticatedAt: row.authenticated_at,
    authorizations: await readAccessAuthorizations(database, row.id),
    applicationId: row.application_id,
    type: row.type,
    ...(row.no_action === null ? {} : { noAction: true as const }),
  };
}

/**
 * An Access's specific Authorizations: each way of an Action it is limited to (none: whatever the account may).
 *
 * @example
 * const authorizations = await readAccessAuthorizations(database, accessId); // [{ actionId, way: "read" }]
 */
export async function readAccessAuthorizations(
  database: Kysely<AccountDatabase>,
  accessId: string,
): Promise<AccessAuthorization[]> {
  const ways = await Promise.all(
    WAYS.map(async (way) => {
      const tables = wayTables(way);
      const rows = await database
        .selectFrom(tables.accessAction)
        .innerJoin(tables.action, `${tables.action}.id`, `${tables.accessAction}.${tables.actionColumn}`)
        .select(`${tables.action}.action_id`)
        .where(`${tables.accessAction}.access_id`, "=", accessId)
        .orderBy(`${tables.action}.action_id`)
        .execute();
      return rows.map(({ action_id }) => ({ actionId: action_id, way }));
    }),
  );
  return ways.flat();
}
