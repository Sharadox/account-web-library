import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ListedAccess } from "@sharadox/account-web-library/access-list/type";
import { WAYS, wayTables } from "@sharadox/account-web-library/way";

/**
 * An account's Accesses in force, newest first: when each was created, when it expires, which one is current, the
 * Application it was given to and its specific Authorizations (ways of Actions).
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
    .leftJoin("access_expiry", "access_expiry.access_id", "access.id")
    .select([
      "access.id",
      "access.created_at",
      "access_expiry.expires_at",
      "application.identifier as application_identifier",
    ])
    .where("access.account_id", "=", accountId)
    .where((expression) =>
      expression.or([
        expression("access_expiry.expires_at", "is", null),
        expression("access_expiry.expires_at", ">", new Date(now)),
      ]),
    )
    .orderBy("access.created_at", "desc")
    .orderBy("access.id", "desc")
    .execute();
  const actions = (
    await Promise.all(
      WAYS.map(async (way) => {
        const tables = wayTables(way);
        const found = await database
          .selectFrom(tables.accessAction)
          .innerJoin("access", "access.id", `${tables.accessAction}.access_id`)
          .innerJoin(tables.action, `${tables.action}.id`, `${tables.accessAction}.${tables.actionColumn}`)
          .innerJoin("action", "action.id", `${tables.action}.action_id`)
          .innerJoin("application", "application.id", "action.application_id")
          .select([
            `${tables.accessAction}.access_id`,
            "application.identifier as application_identifier",
            "action.identifier as action_identifier",
          ])
          .where("access.account_id", "=", accountId)
          .execute();
        return found.map((row) => ({ ...row, way }));
      }),
    )
  )
    .flat()
    .sort(
      (first, second) =>
        first.application_identifier.localeCompare(second.application_identifier) ||
        first.action_identifier.localeCompare(second.action_identifier) ||
        WAYS.indexOf(first.way) - WAYS.indexOf(second.way),
    );
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    current: row.id === currentAccessId,
    applicationIdentifier: row.application_identifier,
    actions: actions
      .filter(({ access_id }) => access_id === row.id)
      .map(({ application_identifier, action_identifier, way }) => ({
        applicationIdentifier: application_identifier,
        actionIdentifier: action_identifier,
        way,
      })),
  }));
}
