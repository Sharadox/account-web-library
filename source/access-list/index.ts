import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccessKind } from "@sharadox/account-web-library/access-kind/type";
import type { ListedAccess } from "@sharadox/account-web-library/access-list/type";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";
import { WAYS, wayTables } from "@sharadox/account-web-library/way";

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

/**
 * An account's Accesses in force, newest first: when each was created, when it expires, which one is current, its kind
 * (human, artificial-intelligence or application), the Application it was given to and its specific Authorizations (ways of Actions).
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const accesses = await listAccesses(database, { accountId, currentAccessId: access.id });
 */
export async function listAccesses(
  database: Kysely<AccountDatabase>,
  {
    accountId,
    currentAccessId,
    now = Date.now(),
    ...page
  }: { accountId: string; currentAccessId?: string; now?: number } & PageInput,
): Promise<Page<ListedAccess>> {
  const query = database
    .selectFrom("access")
    .innerJoin("application", "application.id", "access.application_id")
    .leftJoin("access_expiry", "access_expiry.access_id", "access.id")
    .innerJoin("access_kind", "access_kind.id", "access.access_kind_id")
    .select([
      "access.id",
      "access.created_at",
      "access_expiry.expires_at",
      "application.identifier as application_identifier",
      "access_kind.identifier as kind",
    ])
    .where("access.account_id", "=", accountId)
    .where((expression) =>
      expression.or([
        expression("access_expiry.expires_at", "is", null),
        expression("access_expiry.expires_at", ">", new Date(now)),
      ]),
    );
  const { items: rows, nextCursor } = await readPage(
    query,
    [
      { expression: sql.ref("access.created_at"), direction: "desc", type: "timestamp" },
      { expression: sql.ref("access.id"), direction: "desc", type: "uuid" },
    ],
    page,
  );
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
          .where("access.id", "in", [...rows.map(({ id }) => id), NO_ID])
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
  const items = rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    current: row.id === currentAccessId,
    kind: row.kind as AccessKind,
    applicationIdentifier: row.application_identifier,
    actions: actions
      .filter(({ access_id }) => access_id === row.id)
      .map(({ application_identifier, action_identifier, way }) => ({
        applicationIdentifier: application_identifier,
        actionIdentifier: action_identifier,
        way,
      })),
  }));
  return { items, nextCursor };
}
