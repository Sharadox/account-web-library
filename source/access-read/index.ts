import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { hashAccessToken } from "@sharadox/account-web-library/access-token";

/**
 * The Access a token gives, if it exists and hasn't expired; undefined otherwise. This is also what an Application's
 * token introspection answers.
 *
 * @example
 * const access = await readAccess(database, { token: cookies().get("access")?.value ?? "" });
 */
export async function readAccess(
  database: Kysely<AccountDatabase>,
  { token, now = Date.now() }: { token: string; now?: number },
): Promise<Access | undefined> {
  if (!token) return undefined;
  const row = await database
    .selectFrom("access")
    .leftJoin("access_application", "access_application.access_id", "access.id")
    .select([
      "access.id",
      "access.account_id",
      "access.created_at",
      "access.expires_at",
      "access.authenticated_at",
      "access_application.application_id",
    ])
    .where("access.token_hash", "=", hashAccessToken(token))
    .where((expression) =>
      expression.or([expression("access.expires_at", "is", null), expression("access.expires_at", ">", new Date(now))]),
    )
    .executeTakeFirst();
  if (!row) return undefined;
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
