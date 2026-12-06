import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ActionDefinition, ActionDeletion, DefinedAction } from "@sharadox/account-web-library/action/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { isKey } from "@sharadox/account-web-library/key-check";

/**
 * Defines an Action of an Application (only the owner), or changes whether it requires Authentication (a completed
 * Authentication in the last 10 minutes). Stored as a key; the words come from internationalization.
 *
 * @example
 * await defineAction(database, { actorAccountId, applicationId, key: "order-refund", requiresAuthentication: true });
 */
export async function defineAction(
  database: Kysely<AccountDatabase>,
  {
    actorAccountId,
    applicationId,
    key,
    requiresAuthentication = false,
  }: { actorAccountId: string; applicationId: string; key: string; requiresAuthentication?: boolean },
): Promise<ActionDefinition> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { defined: false, reason: "owner" };
  if (!isKey(key)) return { defined: false, reason: "key-invalid" };
  const action = await database
    .insertInto("action")
    .values({ application_id: applicationId, key, requires_authentication: requiresAuthentication })
    .onConflict((conflict) =>
      conflict.columns(["application_id", "key"]).doUpdateSet({ requires_authentication: requiresAuthentication }),
    )
    .returning("id")
    .executeTakeFirstOrThrow();
  return { defined: true, actionId: action.id };
}

/**
 * Deletes an Action (only the owner): Authorization Groups and Accesses stop granting it.
 *
 * @example
 * await deleteAction(database, { actorAccountId, applicationId, key: "order-refund" });
 */
export async function deleteAction(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId, key }: { actorAccountId: string; applicationId: string; key: string },
): Promise<ActionDeletion> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { deleted: false, reason: "owner" };
  const result = await database
    .deleteFrom("action")
    .where("application_id", "=", applicationId)
    .where("key", "=", key)
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * An Application's Actions, by key.
 *
 * @example
 * const actions = await listActions(database, { applicationId });
 */
export async function listActions(
  database: Kysely<AccountDatabase>,
  { applicationId }: { applicationId: string },
): Promise<DefinedAction[]> {
  const rows = await database
    .selectFrom("action")
    .select(["id", "key", "requires_authentication"])
    .where("application_id", "=", applicationId)
    .orderBy("key")
    .execute();
  return rows.map(({ id, key, requires_authentication }) => ({
    id,
    key,
    requiresAuthentication: requires_authentication,
  }));
}
