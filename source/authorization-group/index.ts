import type { Kysely } from "kysely";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import type {
  AccountAuthorizationGroup,
  ApplicationActor,
  ApplicationAuthorizationGroup,
  AuthorizationGroupCreation,
  AuthorizationGroupDeletion,
  AuthorizationGroupGrant,
  AuthorizationGroupMemberAddition,
  AuthorizationGroupMemberRemoval,
  AuthorizationGroupRevocation,
} from "@sharadox/account-web-library/authorization-group/type";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";

/** The identifier of every Application's Index Authorization Group, which every account using it joins. */
export const INDEX_AUTHORIZATION_GROUP = "index";

const owns = async (database: Kysely<AccountDatabase>, { actorAccountId, applicationId }: ApplicationActor) =>
  (await ownedApplication(database, { accountId: actorAccountId, applicationId })) !== undefined;

const groupId = async (database: Kysely<AccountDatabase>, applicationId: string, identifier: string) =>
  (
    await database
      .selectFrom("authorization_group")
      .select("id")
      .where("application_id", "=", applicationId)
      .where(identifierIs("identifier", identifier))
      .executeTakeFirst()
  )?.id;

const actionId = async (database: Kysely<AccountDatabase>, applicationId: string, identifier: string) =>
  (
    await database
      .selectFrom("action")
      .select("id")
      .where("application_id", "=", applicationId)
      .where(identifierIs("identifier", identifier))
      .executeTakeFirst()
  )?.id;

/**
 * Creates an Authorization Group of an Application (only the owner). The Index group is made with the Application.
 *
 * @example
 * await createAuthorizationGroup(database, { actorAccountId, applicationId, identifier: "staff" });
 */
export async function createAuthorizationGroup(
  database: Kysely<AccountDatabase>,
  { identifier, ...actor }: ApplicationActor & { identifier: string },
): Promise<AuthorizationGroupCreation> {
  if (!(await owns(database, actor))) return { created: false, reason: "owner" };
  if (identifier === INDEX_AUTHORIZATION_GROUP) return { created: false, reason: "index" };
  if (!isDefinedIdentifier(identifier)) return { created: false, reason: "defined-identifier-invalid" };
  const group = await database
    .insertInto("authorization_group")
    .values({ application_id: actor.applicationId, identifier })
    .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doNothing())
    .returning("id")
    .executeTakeFirst();
  return group
    ? { created: true, authorizationGroupId: group.id }
    : { created: false, reason: "defined-identifier-taken" };
}

/**
 * Deletes an Authorization Group (only the owner; never the Index group): its members lose what it granted.
 *
 * @example
 * await deleteAuthorizationGroup(database, { actorAccountId, applicationId, identifier: "staff" });
 */
export async function deleteAuthorizationGroup(
  database: Kysely<AccountDatabase>,
  { identifier, ...actor }: ApplicationActor & { identifier: string },
): Promise<AuthorizationGroupDeletion> {
  if (!(await owns(database, actor))) return { deleted: false, reason: "owner" };
  if (identifier === INDEX_AUTHORIZATION_GROUP) return { deleted: false, reason: "index" };
  const result = await database
    .deleteFrom("authorization_group")
    .where("application_id", "=", actor.applicationId)
    .where(identifierIs("identifier", identifier))
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * Lets a group's members do an Action of the same Application (only the owner); granting twice changes nothing.
 *
 * @example
 * await grantAuthorizationGroupAction(database, { actorAccountId, applicationId, groupIdentifier: "staff", actionIdentifier: "order-refund" });
 */
export async function grantAuthorizationGroupAction(
  database: Kysely<AccountDatabase>,
  {
    groupIdentifier,
    actionIdentifier,
    ...actor
  }: ApplicationActor & { groupIdentifier: string; actionIdentifier: string },
): Promise<AuthorizationGroupGrant> {
  if (!(await owns(database, actor))) return { granted: false, reason: "owner" };
  const group = await groupId(database, actor.applicationId, groupIdentifier);
  const action = await actionId(database, actor.applicationId, actionIdentifier);
  if (!group || !action) return { granted: false, reason: "none" };
  await database
    .insertInto("authorization_group_action")
    .values({ authorization_group_id: group, action_id: action })
    .onConflict((conflict) => conflict.columns(["authorization_group_id", "action_id"]).doNothing())
    .execute();
  return { granted: true };
}

/**
 * Stops a group granting an Action (only the owner).
 *
 * @example
 * await revokeAuthorizationGroupAction(database, { actorAccountId, applicationId, groupIdentifier: "staff", actionIdentifier: "order-refund" });
 */
export async function revokeAuthorizationGroupAction(
  database: Kysely<AccountDatabase>,
  {
    groupIdentifier,
    actionIdentifier,
    ...actor
  }: ApplicationActor & { groupIdentifier: string; actionIdentifier: string },
): Promise<AuthorizationGroupRevocation> {
  if (!(await owns(database, actor))) return { revoked: false, reason: "owner" };
  const group = await groupId(database, actor.applicationId, groupIdentifier);
  const action = await actionId(database, actor.applicationId, actionIdentifier);
  if (!group || !action) return { revoked: false, reason: "none" };
  await database
    .deleteFrom("authorization_group_action")
    .where("authorization_group_id", "=", group)
    .where("action_id", "=", action)
    .execute();
  return { revoked: true };
}

/**
 * Puts an account in a group (only the owner); adding twice changes nothing.
 *
 * @example
 * await addAuthorizationGroupMember(database, { actorAccountId, applicationId, groupIdentifier: "staff", accountId });
 */
export async function addAuthorizationGroupMember(
  database: Kysely<AccountDatabase>,
  { groupIdentifier, accountId, ...actor }: ApplicationActor & { groupIdentifier: string; accountId: string },
): Promise<AuthorizationGroupMemberAddition> {
  if (!(await owns(database, actor))) return { added: false, reason: "owner" };
  const group = await groupId(database, actor.applicationId, groupIdentifier);
  if (!group) return { added: false, reason: "none" };
  await database
    .insertInto("account_authorization_group")
    .values({ account_id: accountId, authorization_group_id: group })
    .onConflict((conflict) => conflict.columns(["account_id", "authorization_group_id"]).doNothing())
    .execute();
  return { added: true };
}

/**
 * Takes an account out of a group (only the owner).
 *
 * @example
 * await removeAuthorizationGroupMember(database, { actorAccountId, applicationId, groupIdentifier: "staff", accountId });
 */
export async function removeAuthorizationGroupMember(
  database: Kysely<AccountDatabase>,
  { groupIdentifier, accountId, ...actor }: ApplicationActor & { groupIdentifier: string; accountId: string },
): Promise<AuthorizationGroupMemberRemoval> {
  if (!(await owns(database, actor))) return { removed: false, reason: "owner" };
  const group = await groupId(database, actor.applicationId, groupIdentifier);
  if (!group) return { removed: false, reason: "none" };
  await database
    .deleteFrom("account_authorization_group")
    .where("account_id", "=", accountId)
    .where("authorization_group_id", "=", group)
    .execute();
  return { removed: true };
}

/**
 * An account's Authorization Groups, for the avatar menu: without the Index groups unless `includeIndex`.
 *
 * @example
 * const groups = await listAccountAuthorizationGroups(database, { accountId }); // [{ applicationIdentifier, groupIdentifier }]
 */
export async function listAccountAuthorizationGroups(
  database: Kysely<AccountDatabase>,
  { accountId, includeIndex = false }: { accountId: string; includeIndex?: boolean },
): Promise<AccountAuthorizationGroup[]> {
  let query = database
    .selectFrom("account_authorization_group")
    .innerJoin("authorization_group", "authorization_group.id", "account_authorization_group.authorization_group_id")
    .innerJoin("application", "application.id", "authorization_group.application_id")
    .select(["application.identifier as application_identifier", "authorization_group.identifier as group_identifier"])
    .where("account_authorization_group.account_id", "=", accountId);
  if (!includeIndex) query = query.where("authorization_group.identifier", "!=", INDEX_AUTHORIZATION_GROUP);
  const rows = await query.orderBy("application.identifier").orderBy("authorization_group.identifier").execute();
  return rows.map(({ application_identifier, group_identifier }) => ({
    applicationIdentifier: application_identifier,
    groupIdentifier: group_identifier,
  }));
}

/**
 * An Application's Authorization Groups, each with the Actions it grants and its number of members.
 *
 * @example
 * const groups = await listApplicationAuthorizationGroups(database, { applicationId });
 */
export async function listApplicationAuthorizationGroups(
  database: Kysely<AccountDatabase>,
  { applicationId }: { applicationId: string },
): Promise<ApplicationAuthorizationGroup[]> {
  const groups = await database
    .selectFrom("authorization_group")
    .select((expression) => [
      "authorization_group.id",
      "authorization_group.identifier",
      expression
        .selectFrom("account_authorization_group")
        .select((count) => count.fn.countAll<string>().as("count"))
        .whereRef("account_authorization_group.authorization_group_id", "=", "authorization_group.id")
        .as("member_count"),
    ])
    .where("application_id", "=", applicationId)
    .orderBy("identifier")
    .execute();
  const grants = await database
    .selectFrom("authorization_group_action")
    .innerJoin("action", "action.id", "authorization_group_action.action_id")
    .select(["authorization_group_action.authorization_group_id", "action.identifier"])
    .where("action.application_id", "=", applicationId)
    .orderBy("action.identifier")
    .execute();
  return groups.map(({ id, identifier, member_count }) => ({
    id,
    identifier,
    actionIdentifiers: grants.filter((grant) => grant.authorization_group_id === id).map((grant) => grant.identifier),
    memberCount: Number(member_count),
  }));
}
