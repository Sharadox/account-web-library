import type { Kysely } from "kysely";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ActionDefinition, ActionDeletion, DefinedAction } from "@sharadox/account-web-library/action/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";

/**
 * Defines an Action of an Application (only the owner), or changes whether it requires Authentication (a completed
 * Authentication in the last 10 minutes). Stored as a identifier; the words come from internationalization.
 *
 * @example
 * await defineAction(database, { actorAccountId, applicationId, identifier: "order-refund", requiresAuthentication: true });
 */
export async function defineAction(
  database: Kysely<AccountDatabase>,
  {
    actorAccountId,
    applicationId,
    identifier,
    requiresAuthentication = false,
  }: { actorAccountId: string; applicationId: string; identifier: string; requiresAuthentication?: boolean },
): Promise<ActionDefinition> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { defined: false, reason: "owner" };
  if (!isDefinedIdentifier(identifier)) return { defined: false, reason: "defined-identifier-invalid" };
  const action = await database
    .insertInto("action")
    .values({ application_id: applicationId, identifier })
    .onConflict((conflict) =>
      conflict.expression(identifierConflict("application_id")).doUpdateSet({ application_id: applicationId }),
    )
    .returning("id")
    .executeTakeFirstOrThrow();
  await setAuthenticationRequired(database, [action.id], requiresAuthentication);
  return { defined: true, actionId: action.id };
}

/**
 * Makes Actions require an Authentication (an `authentication_required_action` row each) or not.
 *
 * @example
 * await setAuthenticationRequired(database, [actionId], true);
 */
export async function setAuthenticationRequired(
  database: Kysely<AccountDatabase>,
  actionIds: string[],
  required: boolean,
): Promise<void> {
  if (actionIds.length === 0) return;
  if (required)
    await database
      .insertInto("authentication_required_action")
      .values(actionIds.map((actionId) => ({ action_id: actionId })))
      .onConflict((conflict) => conflict.column("action_id").doNothing())
      .execute();
  else await database.deleteFrom("authentication_required_action").where("action_id", "in", actionIds).execute();
}

/**
 * Deletes an Action (only the owner): Authorization Groups and Accesses stop granting it.
 *
 * @example
 * await deleteAction(database, { actorAccountId, applicationId, identifier: "order-refund" });
 */
export async function deleteAction(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId, identifier }: { actorAccountId: string; applicationId: string; identifier: string },
): Promise<ActionDeletion> {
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
 * An Application's Actions, by identifier.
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
    .leftJoin("authentication_required_action", "authentication_required_action.action_id", "action.id")
    .select((expression) => [
      "action.id",
      "action.identifier",
      expression("authentication_required_action.id", "is not", null).$castTo<boolean>().as("requires_authentication"),
    ])
    .where("action.application_id", "=", applicationId)
    .orderBy("action.identifier")
    .execute();
  return rows.map(({ id, identifier, requires_authentication }) => ({
    id,
    identifier,
    requiresAuthentication: requires_authentication,
  }));
}
