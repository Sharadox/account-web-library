import { sql, type Kysely } from "kysely";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ActionDefine, ActionDelete, ActionWays, DefinedAction } from "@sharadox/account-web-library/action/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { WAYS, isWay, wayTables } from "@sharadox/account-web-library/way";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

/** Whether `ways` names at least one way and only ways, each with its setting. */
const validWays = (ways: ActionWays) =>
  Object.keys(ways).length > 0 && Object.entries(ways).every(([way, setting]) => isWay(way) && setting !== undefined);

/**
 * Sets the ways of an Action exactly (those not given go, with their Role links and Access Authorizations), each
 * with its Authentication requirement; run it in the transaction that made the Action (the database checks at commit
 * that every Action has a way).
 *
 * @example
 * await setActionWays(transaction, actionId, { read: { requiresAuthentication: false } });
 */
export async function setActionWays(
  database: Kysely<AccountDatabase>,
  actionId: string,
  ways: ActionWays,
): Promise<void> {
  for (const way of WAYS) {
    const tables = wayTables(way);
    const setting = ways[way];
    if (!setting) {
      await database.deleteFrom(tables.action).where("action_id", "=", actionId).execute();
      continue;
    }
    await database
      .insertInto(tables.action)
      .values({ action_id: actionId })
      .onConflict((conflict) => conflict.column("action_id").doNothing())
      .execute();
    const { id } = await database
      .selectFrom(tables.action)
      .select("id")
      .where("action_id", "=", actionId)
      .executeTakeFirstOrThrow();
    if (setting.requiresAuthentication)
      await database
        .insertInto(tables.authenticationRequired)
        .values({ [tables.actionColumn]: id } as { action_create_id: string })
        .onConflict((conflict) => conflict.column(tables.actionColumn).doNothing())
        .execute();
    else await database.deleteFrom(tables.authenticationRequired).where(tables.actionColumn, "=", id).execute();
  }
}

/**
 * Defines an Action of an Application (only the owner): a thing, by a noun identifier (`order`; the words come from
 * internationalization), done in at least one of four ways (`create`, `read`, `write`, `delete`), each requiring a
 * completed Authentication in the last 10 minutes or not. Defining it again sets its ways exactly.
 *
 * @example
 * await defineAction(database, {
 *   actorAccountId,
 *   applicationId,
 *   identifier: "order",
 *   ways: { create: { requiresAuthentication: false }, delete: { requiresAuthentication: true } },
 * });
 */
export async function defineAction(
  database: Kysely<AccountDatabase>,
  {
    actorAccountId,
    applicationId,
    identifier,
    ways,
  }: { actorAccountId: string; applicationId: string; identifier: string; ways: ActionWays },
): Promise<ActionDefine> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { defined: false, reason: "owner" };
  if (!isDefinedIdentifier(identifier)) return { defined: false, reason: "defined-identifier-invalid" };
  if (!validWays(ways)) return { defined: false, reason: "way-invalid" };
  return inTransaction(database, async (transaction): Promise<ActionDefine> => {
    const action = await transaction
      .insertInto("action")
      .values({ application_id: applicationId, identifier })
      .onConflict((conflict) =>
        conflict.expression(identifierConflict("application_id")).doUpdateSet({ application_id: applicationId }),
      )
      .returning("id")
      .executeTakeFirstOrThrow();
    await setActionWays(transaction, action.id, ways);
    return { defined: true, actionId: action.id };
  });
}

/**
 * Deletes an Action (only the owner), with its ways: Roles and Accesses stop reaching it.
 *
 * @example
 * await deleteAction(database, { actorAccountId, applicationId, identifier: "order" });
 */
export async function deleteAction(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId, identifier }: { actorAccountId: string; applicationId: string; identifier: string },
): Promise<ActionDelete> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { deleted: false, reason: "owner" };
  const result = await database
    .deleteFrom("action")
    .where("application_id", "=", applicationId)
    .where(identifierIs("identifier", identifier))
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * An Application's Actions, by identifier, each with its ways and their Authentication requirement.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const actions = await listActions(database, { applicationId }); // [{ id, identifier, ways: [{ way: "read", requiresAuthentication: false }] }]
 */
export async function listActions(
  database: Kysely<AccountDatabase>,
  { applicationId, ...page }: { applicationId: string } & PageInput,
): Promise<Page<DefinedAction>> {
  const { items: actions, nextCursor } = await readPage(
    database.selectFrom("action").select(["id", "identifier"]).where("application_id", "=", applicationId),
    [
      { expression: sql`lower(identifier)`, direction: "asc", type: "text" },
      { expression: sql.ref("id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  const ways = await Promise.all(
    WAYS.map(async (way) => {
      const tables = wayTables(way);
      const rows = await database
        .selectFrom(tables.action)
        .innerJoin("action", "action.id", `${tables.action}.action_id`)
        .select((expression) => [
          `${tables.action}.action_id`,
          expression
            .exists(
              expression
                .selectFrom(tables.authenticationRequired)
                .select(`${tables.authenticationRequired}.id`)
                .whereRef(`${tables.authenticationRequired}.${tables.actionColumn}`, "=", `${tables.action}.id`),
            )
            .$castTo<boolean>()
            .as("requires_authentication"),
        ])
        .where("action.application_id", "=", applicationId)
        .where("action.id", "in", [...actions.map(({ id }) => id), NO_ID])
        .execute();
      return rows.map((row) => ({ actionId: row.action_id, way, requiresAuthentication: row.requires_authentication }));
    }),
  );
  const items = actions.map(({ id, identifier }) => ({
    id,
    identifier,
    ways: ways
      .flat()
      .flatMap(({ actionId, way, requiresAuthentication }) =>
        actionId === id ? [{ way, requiresAuthentication }] : [],
      ),
  }));
  return { items, nextCursor };
}
