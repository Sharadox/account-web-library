import type { Kysely } from "kysely";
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
import { isKey } from "@sharadox/account-web-library/key-check";

/** The key of every Application's Index Authorization Group, which every account using it joins. */
export const INDEX_AUTHORIZATION_GROUP = "index";

const owns = async (database: Kysely<AccountDatabase>, { actorAccountId, applicationId }: ApplicationActor) =>
  (await ownedApplication(database, { accountId: actorAccountId, applicationId })) !== undefined;

const groupId = async (database: Kysely<AccountDatabase>, applicationId: string, key: string) =>
  (
    await database
      .selectFrom("authorization_group")
      .select("id")
      .where("application_id", "=", applicationId)
      .where("key", "=", key)
      .executeTakeFirst()
  )?.id;

const actionId = async (database: Kysely<AccountDatabase>, applicationId: string, key: string) =>
  (
    await database
      .selectFrom("action")
      .select("id")
      .where("application_id", "=", applicationId)
      .where("key", "=", key)
      .executeTakeFirst()
  )?.id;

/**
 * Creates an Authorization Group of an Application (only the owner). The Index group is made with the Application.
 *
 * @example
 * await createAuthorizationGroup(database, { actorAccountId, applicationId, key: "staff" });
 */
export async function createAuthorizationGroup(
  database: Kysely<AccountDatabase>,
  { key, ...actor }: ApplicationActor & { key: string },
): Promise<AuthorizationGroupCreation> {
  if (!(await owns(database, actor))) return { created: false, reason: "owner" };
  if (key === INDEX_AUTHORIZATION_GROUP) return { created: false, reason: "index" };
  if (!isKey(key)) return { created: false, reason: "key-invalid" };
  const group = await database
    .insertInto("authorization_group")
    .values({ application_id: actor.applicationId, key })
    .onConflict((conflict) => conflict.columns(["application_id", "key"]).doNothing())
    .returning("id")
    .executeTakeFirst();
  return group ? { created: true, authorizationGroupId: group.id } : { created: false, reason: "key-taken" };
}

/**
 * Deletes an Authorization Group (only the owner; never the Index group): its members lose what it granted.
 *
 * @example
 * await deleteAuthorizationGroup(database, { actorAccountId, applicationId, key: "staff" });
 */
export async function deleteAuthorizationGroup(
  database: Kysely<AccountDatabase>,
  { key, ...actor }: ApplicationActor & { key: string },
): Promise<AuthorizationGroupDeletion> {
  if (!(await owns(database, actor))) return { deleted: false, reason: "owner" };
  if (key === INDEX_AUTHORIZATION_GROUP) return { deleted: false, reason: "index" };
  const result = await database
    .deleteFrom("authorization_group")
    .where("application_id", "=", actor.applicationId)
    .where("key", "=", key)
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * Lets a group's members do an Action of the same Application (only the owner); granting twice changes nothing.
 *
 * @example
 * await grantAuthorizationGroupAction(database, { actorAccountId, applicationId, groupKey: "staff", actionKey: "order-refund" });
 */
export async function grantAuthorizationGroupAction(
  database: Kysely<AccountDatabase>,
  { groupKey, actionKey, ...actor }: ApplicationActor & { groupKey: string; actionKey: string },
): Promise<AuthorizationGroupGrant> {
  if (!(await owns(database, actor))) return { granted: false, reason: "owner" };
  const group = await groupId(database, actor.applicationId, groupKey);
  const action = await actionId(database, actor.applicationId, actionKey);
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
 * await revokeAuthorizationGroupAction(database, { actorAccountId, applicationId, groupKey: "staff", actionKey: "order-refund" });
 */
export async function revokeAuthorizationGroupAction(
  database: Kysely<AccountDatabase>,
  { groupKey, actionKey, ...actor }: ApplicationActor & { groupKey: string; actionKey: string },
): Promise<AuthorizationGroupRevocation> {
  if (!(await owns(database, actor))) return { revoked: false, reason: "owner" };
  const group = await groupId(database, actor.applicationId, groupKey);
  const action = await actionId(database, actor.applicationId, actionKey);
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
 * await addAuthorizationGroupMember(database, { actorAccountId, applicationId, groupKey: "staff", accountId });
 */
export async function addAuthorizationGroupMember(
  database: Kysely<AccountDatabase>,
  { groupKey, accountId, ...actor }: ApplicationActor & { groupKey: string; accountId: string },
): Promise<AuthorizationGroupMemberAddition> {
  if (!(await owns(database, actor))) return { added: false, reason: "owner" };
  const group = await groupId(database, actor.applicationId, groupKey);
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
 * await removeAuthorizationGroupMember(database, { actorAccountId, applicationId, groupKey: "staff", accountId });
 */
export async function removeAuthorizationGroupMember(
  database: Kysely<AccountDatabase>,
  { groupKey, accountId, ...actor }: ApplicationActor & { groupKey: string; accountId: string },
): Promise<AuthorizationGroupMemberRemoval> {
  if (!(await owns(database, actor))) return { removed: false, reason: "owner" };
  const group = await groupId(database, actor.applicationId, groupKey);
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
 * const groups = await listAccountAuthorizationGroups(database, { accountId }); // [{ applicationKey, groupKey }]
 */
export async function listAccountAuthorizationGroups(
  database: Kysely<AccountDatabase>,
  { accountId, includeIndex = false }: { accountId: string; includeIndex?: boolean },
): Promise<AccountAuthorizationGroup[]> {
  let query = database
    .selectFrom("account_authorization_group")
    .innerJoin("authorization_group", "authorization_group.id", "account_authorization_group.authorization_group_id")
    .innerJoin("application", "application.id", "authorization_group.application_id")
    .select(["application.key as application_key", "authorization_group.key as group_key"])
    .where("account_authorization_group.account_id", "=", accountId);
  if (!includeIndex) query = query.where("authorization_group.key", "!=", INDEX_AUTHORIZATION_GROUP);
  const rows = await query.orderBy("application.key").orderBy("authorization_group.key").execute();
  return rows.map(({ application_key, group_key }) => ({ applicationKey: application_key, groupKey: group_key }));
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
      "authorization_group.key",
      expression
        .selectFrom("account_authorization_group")
        .select((count) => count.fn.countAll<string>().as("count"))
        .whereRef("account_authorization_group.authorization_group_id", "=", "authorization_group.id")
        .as("member_count"),
    ])
    .where("application_id", "=", applicationId)
    .orderBy("key")
    .execute();
  const grants = await database
    .selectFrom("authorization_group_action")
    .innerJoin("action", "action.id", "authorization_group_action.action_id")
    .select(["authorization_group_action.authorization_group_id", "action.key"])
    .where("action.application_id", "=", applicationId)
    .orderBy("action.key")
    .execute();
  return groups.map(({ id, key, member_count }) => ({
    id,
    key,
    actionKeys: grants.filter((grant) => grant.authorization_group_id === id).map((grant) => grant.key),
    memberCount: Number(member_count),
  }));
}
