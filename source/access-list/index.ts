import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ListedAccess } from "@sharadox/account-web-library/access-list/type";

/**
 * An account's Accesses in force, newest first: when each was created, when it expires, which one is current, the
 * Application it was given to and its specific Authorizations.
 *
 * @example
 * const accesses = await listAccesses(database, { accountId, currentAccessId: access.id });
 */
export async function listAccesses(
  database: Kysely<AccountDatabase>,
  { accountId, currentAccessId, now = Date.now() }: { accountId: string; currentAccessId?: string; now?: number },
): Promise<ListedAccess[]> {
  const rows = await database
    .selectFrom("access")
    .innerJoin("application", "application.id", "access.application_id")
    .select(["access.id", "access.created_at", "access.expires_at", "application.identifier as application_identifier"])
    .where("access.account_id", "=", accountId)
    .where((expression) =>
      expression.or([expression("access.expires_at", "is", null), expression("access.expires_at", ">", new Date(now))]),
    )
    .orderBy("access.created_at", "desc")
    .orderBy("access.id", "desc")
    .execute();
  const actions = await database
    .selectFrom("access_action")
    .innerJoin("access", "access.id", "access_action.access_id")
    .innerJoin("action", "action.id", "access_action.action_id")
    .innerJoin("application", "application.id", "action.application_id")
    .select([
      "access_action.access_id",
      "application.identifier as application_identifier",
      "action.identifier as action_identifier",
    ])
    .where("access.account_id", "=", accountId)
    .orderBy("application.identifier")
    .orderBy("action.identifier")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    current: row.id === currentAccessId,
    applicationIdentifier: row.application_identifier,
    actions: actions
      .filter(({ access_id }) => access_id === row.id)
      .map(({ application_identifier, action_identifier }) => ({
        applicationIdentifier: application_identifier,
        actionIdentifier: action_identifier,
      })),
  }));
}
