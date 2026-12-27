import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { decryptAccountName } from "@sharadox/account-web-library/account-name-field";
import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { sql, type Kysely } from "kysely";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import type {
  AccountRole,
  AccountRoleAdd,
  AccountRoleRemove,
  ApplicationActor,
  ApplicationRole,
  Effect,
  RoleAction,
  RoleActionDelete,
  RoleActionSet,
  RoleCreate,
  RoleDelete,
  RoleMember,
} from "@sharadox/account-web-library/role/type";
import { WAYS, wayTables } from "@sharadox/account-web-library/way";
import type { Way } from "@sharadox/account-web-library/way/type";
import { readPage } from "@sharadox/account-web-library/page";
import { INDEX_ROLE } from "@sharadox/account-web-library/role-identifier";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

export { INDEX_ROLE };

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

const owns = async (database: Kysely<AccountDatabase>, { actorAccountId, applicationId }: ApplicationActor) =>
  (await ownedApplication(database, { accountId: actorAccountId, applicationId })) !== undefined;

const roleId = async (database: Kysely<AccountDatabase>, applicationId: string, identifier: string) =>
  (
    await database
      .selectFrom("role")
      .select("id")
      .where("application_id", "=", applicationId)
      .where(identifierIs("identifier", identifier))
      .executeTakeFirst()
  )?.id;

/**
 * The id of a way of an Application's Action (its `action_<way>` row), by the Action's identifier, if it has it.
 *
 * @example
 * const actionWayId = await findActionWayId(database, { applicationId, actionIdentifier: "order", way: "read" });
 */
export async function findActionWayId(
  database: Kysely<AccountDatabase>,
  { applicationId, actionIdentifier, way }: { applicationId: string; actionIdentifier: string; way: Way },
): Promise<string | undefined> {
  const tables = wayTables(way);
  return (
    await database
      .selectFrom(tables.action)
      .innerJoin("action", "action.id", `${tables.action}.action_id`)
      .select(`${tables.action}.id`)
      .where("action.application_id", "=", applicationId)
      .where(identifierIs("action.identifier", actionIdentifier))
      .executeTakeFirst()
  )?.id;
}

/**
 * Links a Role to a way of an Action (its `action_<way>` row) with an effect, all at once: the link and its one type
 * (Permission or Prohibition) are written together, replacing the other type. Linking again changes nothing.
 *
 * @example
 * await setRoleWay(transaction, { roleId, way: "read", actionWayId, effect: "permission" });
 */
export async function setRoleWay(
  database: Kysely<AccountDatabase>,
  { roleId: role, way, actionWayId, effect }: { roleId: string; way: Way; actionWayId: string; effect: Effect },
): Promise<void> {
  const tables = wayTables(way);
  await inTransaction(database, async (transaction) => {
    await transaction
      .insertInto(tables.roleAction)
      .values({ role_id: role, [tables.actionColumn]: actionWayId } as { role_id: string; action_create_id: string })
      .onConflict((conflict) => conflict.columns(["role_id", tables.actionColumn]).doNothing())
      .execute();
    const { id } = await transaction
      .selectFrom(tables.roleAction)
      .select("id")
      .where("role_id", "=", role)
      .where(tables.actionColumn, "=", actionWayId)
      .executeTakeFirstOrThrow();
    const [kept, other] =
      effect === "permission" ? [tables.permission, tables.prohibition] : [tables.prohibition, tables.permission];
    await transaction.deleteFrom(other).where(tables.roleActionColumn, "=", id).execute();
    await transaction
      .insertInto(kept)
      .values({ [tables.roleActionColumn]: id } as { role_action_create_id: string })
      .onConflict((conflict) => conflict.column(tables.roleActionColumn).doNothing())
      .execute();
  });
}

/**
 * The id of an Application's Role, made when missing (by code setting an Application up, so no owner check and any
 * identifier, the Ban Role included). A Role's identifier is unique across every Application: throws when another
 * Application's Role has it.
 *
 * @example
 * const roleId = await findOrCreateRole(transaction, { applicationId, identifier: "ban" });
 */
export async function findOrCreateRole(
  database: Kysely<AccountDatabase>,
  { applicationId, identifier }: { applicationId: string; identifier: string },
): Promise<string> {
  await database
    .insertInto("role")
    .values({ application_id: applicationId, identifier })
    .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
    .execute();
  const id = await roleId(database, applicationId, identifier);
  if (id === undefined) throw new Error(`the Role identifier "${identifier}" is another Application's`);
  return id;
}

/**
 * The id of an Application's Index Role (`role_index`), if it has one.
 *
 * @example
 * const roleId = await findIndexRole(database, applicationId);
 */
export async function findIndexRole(
  database: Kysely<AccountDatabase>,
  applicationId: string,
): Promise<string | undefined> {
  return (
    await database
      .selectFrom("role_index")
      .select("role_id")
      .where("application_id", "=", applicationId)
      .executeTakeFirst()
  )?.role_id;
}

/**
 * The id of an Application's Index Role, which every account using it is given, made when missing (by code setting
 * an Application up): with this identifier (one it had under another is renamed to it), marked as the Application's
 * Index Role (`role_index`). Throws when another Application's Role has the identifier.
 *
 * @example
 * const roleId = await findOrCreateIndexRole(transaction, { applicationId, identifier: "platform-index" });
 */
export async function findOrCreateIndexRole(
  database: Kysely<AccountDatabase>,
  { applicationId, identifier }: { applicationId: string; identifier: string },
): Promise<string> {
  return inTransaction(database, async (transaction) => {
    const marked = await findIndexRole(transaction, applicationId);
    if (marked !== undefined) {
      const taken = await transaction
        .selectFrom("role")
        .select("id")
        .where(identifierIs("identifier", identifier))
        .where("id", "<>", marked)
        .executeTakeFirst();
      if (taken) throw new Error(`the Role identifier "${identifier}" is another Role's`);
      await transaction
        .updateTable("role")
        .set({ identifier })
        .where("id", "=", marked)
        .where("identifier", "<>", identifier)
        .execute();
      return marked;
    }
    const id = await findOrCreateRole(transaction, { applicationId, identifier });
    await transaction.insertInto("role_index").values({ role_id: id, application_id: applicationId }).execute();
    return id;
  });
}

/** Whether a Role is its Application's Index Role. */
const isIndexRole = async (database: Kysely<AccountDatabase>, id: string) =>
  (await database.selectFrom("role_index").select("id").where("role_id", "=", id).executeTakeFirst()) !== undefined;

/** Whether a Role is its Application's entry Role (`role_entry`: the accounts let in while it is closed). */
const isEntryRole = async (database: Kysely<AccountDatabase>, id: string) =>
  (await database.selectFrom("role_entry").select("id").where("role_id", "=", id).executeTakeFirst()) !== undefined;

/**
 * Creates a Role of an Application (only the owner). The Index Role is made with the Application.
 *
 * @example
 * await createRole(database, { actorAccountId, applicationId, identifier: "staff" });
 */
export async function createRole(
  database: Kysely<AccountDatabase>,
  { identifier, ...actor }: ApplicationActor & { identifier: string },
): Promise<RoleCreate> {
  if (!(await owns(database, actor))) return { created: false, reason: "owner" };
  if (identifier.toLowerCase() === INDEX_ROLE) return { created: false, reason: "index" };
  if (!isDefinedIdentifier(identifier)) return { created: false, reason: "defined-identifier-invalid" };
  // Unique across every Application: another Application's Role with it makes it taken too.
  const role = await database
    .insertInto("role")
    .values({ application_id: actor.applicationId, identifier })
    .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
    .returning("id")
    .executeTakeFirst();
  return role ? { created: true, roleId: role.id } : { created: false, reason: "defined-identifier-taken" };
}

/**
 * Deletes a Role (only the owner; never the Index Role, `index`, nor the entry Role, `entry`: deleting it would shut
 * a closed Application's owner out until its next set-up): the accounts given it, by hand or by a Punishment, lose
 * what it permitted and prohibited.
 *
 * @example
 * await deleteRole(database, { actorAccountId, applicationId, identifier: "staff" });
 */
export async function deleteRole(
  database: Kysely<AccountDatabase>,
  { identifier, ...actor }: ApplicationActor & { identifier: string },
): Promise<RoleDelete> {
  if (!(await owns(database, actor))) return { deleted: false, reason: "owner" };
  const id = await roleId(database, actor.applicationId, identifier);
  if (id === undefined) return { deleted: false, reason: "none" };
  if (await isIndexRole(database, id)) return { deleted: false, reason: "index" };
  if (await isEntryRole(database, id)) return { deleted: false, reason: "entry" };
  await database.deleteFrom("role").where("id", "=", id).execute();
  return { deleted: true };
}

/**
 * Makes a Role permit or prohibit a way of an Action of the same Application (only the owner); setting it again
 * changes its effect. A Prohibition beats a Permission another of the account's Roles gives.
 *
 * @example
 * await setRoleAction(database, { actorAccountId, applicationId, roleIdentifier: "staff", actionIdentifier: "order", way: "delete", effect: "permission" });
 */
export async function setRoleAction(
  database: Kysely<AccountDatabase>,
  {
    roleIdentifier,
    actionIdentifier,
    way,
    effect,
    ...actor
  }: ApplicationActor & { roleIdentifier: string; actionIdentifier: string; way: Way; effect: Effect },
): Promise<RoleActionSet> {
  if (!(await owns(database, actor))) return { set: false, reason: "owner" };
  const role = await roleId(database, actor.applicationId, roleIdentifier);
  const actionWayId = await findActionWayId(database, { applicationId: actor.applicationId, actionIdentifier, way });
  if (!role || !actionWayId) return { set: false, reason: "none" };
  await setRoleWay(database, { roleId: role, way, actionWayId, effect });
  return { set: true };
}

/**
 * Deletes a Role's link to a way of an Action (only the owner), whatever its effect.
 *
 * @example
 * await deleteRoleAction(database, { actorAccountId, applicationId, roleIdentifier: "staff", actionIdentifier: "order", way: "delete" });
 */
export async function deleteRoleAction(
  database: Kysely<AccountDatabase>,
  {
    roleIdentifier,
    actionIdentifier,
    way,
    ...actor
  }: ApplicationActor & { roleIdentifier: string; actionIdentifier: string; way: Way },
): Promise<RoleActionDelete> {
  if (!(await owns(database, actor))) return { deleted: false, reason: "owner" };
  const role = await roleId(database, actor.applicationId, roleIdentifier);
  const actionWayId = await findActionWayId(database, { applicationId: actor.applicationId, actionIdentifier, way });
  if (!role || !actionWayId) return { deleted: false, reason: "none" };
  const tables = wayTables(way);
  const result = await database
    .deleteFrom(tables.roleAction)
    .where("role_id", "=", role)
    .where(tables.actionColumn, "=", actionWayId)
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * Gives an account a Role by hand (only the owner); giving it twice changes nothing.
 *
 * @example
 * await addAccountRole(database, { actorAccountId, applicationId, roleIdentifier: "staff", accountId });
 */
export async function addAccountRole(
  database: Kysely<AccountDatabase>,
  { roleIdentifier, accountId, ...actor }: ApplicationActor & { roleIdentifier: string; accountId: string },
): Promise<AccountRoleAdd> {
  if (!(await owns(database, actor))) return { added: false, reason: "owner" };
  const role = await roleId(database, actor.applicationId, roleIdentifier);
  if (!role) return { added: false, reason: "none" };
  await database
    .insertInto("account_role")
    .values({ account_id: accountId, role_id: role })
    .onConflict((conflict) => conflict.columns(["account_id", "role_id"]).doNothing())
    .execute();
  return { added: true };
}

/**
 * Takes a Role given by hand from an account (only the owner); a Punishment's Roles go only with the Punishment.
 *
 * @example
 * await removeAccountRole(database, { actorAccountId, applicationId, roleIdentifier: "staff", accountId });
 */
export async function removeAccountRole(
  database: Kysely<AccountDatabase>,
  { roleIdentifier, accountId, ...actor }: ApplicationActor & { roleIdentifier: string; accountId: string },
): Promise<AccountRoleRemove> {
  if (!(await owns(database, actor))) return { removed: false, reason: "owner" };
  const role = await roleId(database, actor.applicationId, roleIdentifier);
  if (!role) return { removed: false, reason: "none" };
  await database.deleteFrom("account_role").where("account_id", "=", accountId).where("role_id", "=", role).execute();
  return { removed: true };
}

/**
 * The Roles an account was given by hand, for the avatar menu: without the Index Roles unless `includeIndex`.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const roles = await listAccountRoles(database, { accountId }); // [{ applicationIdentifier, roleIdentifier }]
 */
export async function listAccountRoles(
  database: Kysely<AccountDatabase>,
  { accountId, includeIndex = false, ...page }: { accountId: string; includeIndex?: boolean } & PageInput,
): Promise<Page<AccountRole>> {
  let query = database
    .selectFrom("account_role")
    .innerJoin("role", "role.id", "account_role.role_id")
    .innerJoin("application", "application.id", "role.application_id")
    .select(["application.identifier as application_identifier", "role.identifier as role_identifier"])
    .where("account_role.account_id", "=", accountId);
  if (!includeIndex)
    query = query.where(({ not, exists, selectFrom }) =>
      not(exists(selectFrom("role_index").select("role_index.id").whereRef("role_index.role_id", "=", "role.id"))),
    );
  const { items, nextCursor } = await readPage(
    query,
    [
      { expression: sql.ref("application.identifier"), direction: "asc", type: "text" },
      { expression: sql.ref("role.identifier"), direction: "asc", type: "text" },
      { expression: sql.ref("account_role.id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  return {
    items: items.map(({ application_identifier, role_identifier }) => ({
      applicationIdentifier: application_identifier,
      roleIdentifier: role_identifier,
    })),
    nextCursor,
  };
}

/**
 * An Application's Roles, each with its links to ways (Permission or Prohibition) and the number of accounts given
 * it by hand.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const roles = await listApplicationRoles(database, { applicationId });
 */
export async function listApplicationRoles(
  database: Kysely<AccountDatabase>,
  { applicationId, ...page }: { applicationId: string } & PageInput,
): Promise<Page<ApplicationRole>> {
  const query = database
    .selectFrom("role")
    .select((expression) => [
      "role.id",
      "role.identifier",
      expression
        .exists(
          expression.selectFrom("role_index").select("role_index.id").whereRef("role_index.role_id", "=", "role.id"),
        )
        .$castTo<boolean>()
        .as("index"),
      expression
        .selectFrom("account_role")
        .select((count) => count.fn.countAll<string>().as("count"))
        .whereRef("account_role.role_id", "=", "role.id")
        .as("member_count"),
    ])
    .where("application_id", "=", applicationId);
  const { items: roles, nextCursor } = await readPage(
    query,
    [
      { expression: sql`lower(role.identifier)`, direction: "asc", type: "text" },
      { expression: sql.ref("role.id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  const roleIds = [...roles.map(({ id }) => id), NO_ID];
  const links = (
    await Promise.all(
      WAYS.map(async (way) => {
        const tables = wayTables(way);
        const rows = await database
          .selectFrom(tables.roleAction)
          .innerJoin(tables.action, `${tables.action}.id`, `${tables.roleAction}.${tables.actionColumn}`)
          .innerJoin("action", "action.id", `${tables.action}.action_id`)
          .select((expression) => [
            `${tables.roleAction}.role_id`,
            "action.identifier",
            expression
              .exists(
                expression
                  .selectFrom(tables.prohibition)
                  .select(`${tables.prohibition}.id`)
                  .whereRef(`${tables.prohibition}.${tables.roleActionColumn}`, "=", `${tables.roleAction}.id`),
              )
              .$castTo<boolean>()
              .as("prohibited"),
          ])
          .where("action.application_id", "=", applicationId)
          .where(`${tables.roleAction}.role_id`, "in", roleIds)
          .execute();
        return rows.map((row) => ({ ...row, way }));
      }),
    )
  ).flat();
  const items = roles.map(({ id, identifier, index, member_count }) => ({
    id,
    identifier,
    index,
    actions: links
      .filter(({ role_id }) => role_id === id)
      .map((link): RoleAction => ({
        actionIdentifier: link.identifier,
        way: link.way,
        effect: link.prohibited ? "prohibition" : "permission",
      }))
      .sort(
        (first, second) =>
          first.actionIdentifier.toLowerCase().localeCompare(second.actionIdentifier.toLowerCase()) ||
          WAYS.indexOf(first.way) - WAYS.indexOf(second.way),
      ),
    memberCount: Number(member_count),
  }));
  return { items, nextCursor };
}

/**
 * A page of the accounts given one of an Application's Roles by hand, in the order they were given it, each with its
 * Name and Identifier: for the Application's owner only (undefined for anyone else; an unknown Role has none).
 *
 * @example
 * const members = await listRoleMembers(database, { keyring, actorAccountId, applicationId, roleIdentifier: "staff" });
 */
export async function listRoleMembers(
  database: Kysely<AccountDatabase>,
  {
    keyring,
    roleIdentifier,
    cursor,
    limit,
    ...actor
  }: ApplicationActor & { keyring: FieldKeyring; roleIdentifier: string } & PageInput,
): Promise<Page<RoleMember> | undefined> {
  if (!(await owns(database, actor))) return undefined;
  const query = database
    .selectFrom("account_role")
    .innerJoin("role", "role.id", "account_role.role_id")
    .innerJoin("account", "account.id", "account_role.account_id")
    .innerJoin("account_identifier", "account_identifier.account_id", "account.id")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select(["account.id as account_id", "account.name_ciphertext", "identifier.value_ciphertext"])
    .where("role.application_id", "=", actor.applicationId)
    .where(identifierIs("role.identifier", roleIdentifier));
  const { items, nextCursor } = await readPage(
    query,
    [{ expression: sql.ref("account_role.id"), direction: "asc", type: "uuid" }],
    { cursor, limit },
  );
  return {
    items: await Promise.all(
      items.map(async ({ account_id, name_ciphertext, value_ciphertext }) => ({
        accountId: account_id,
        name: await decryptAccountName(keyring, name_ciphertext),
        identifier: await decryptIdentifierValue(keyring, value_ciphertext),
      })),
    ),
    nextCursor,
  };
}
