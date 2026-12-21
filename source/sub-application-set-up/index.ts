import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { SubApplicationSetUp } from "@sharadox/account-web-library/sub-application-set-up/type";
import { BAN_PUNISHMENT } from "@sharadox/account-web-library/account-application";
import { setActionWays } from "@sharadox/account-web-library/action";
import { setApplicationLanguages } from "@sharadox/account-web-library/application-language";
import { sql } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import { addLanguage } from "@sharadox/account-web-library/language-add";
import { findOrCreatePreparedAccount } from "@sharadox/account-web-library/prepared-account";
import { findOrCreateIndexRole, findOrCreateRole, setRoleWay } from "@sharadox/account-web-library/role";
import { WAYS, isWay, wayTables } from "@sharadox/account-web-library/way";

/** Its Index and Ban Roles' identifiers, from its `rolePrefix`. */
const ownRoles = ({ rolePrefix }: SubApplicationSetUp) => ({ index: `${rolePrefix}-index`, ban: `${rolePrefix}-ban` });

/** Throws on a declaration that can't be set up, before anything is written. */
const checkDeclaration = (declaration: SubApplicationSetUp) => {
  const { identifier, actions, roles, previewAccounts = [] } = declaration;
  const own = ownRoles(declaration);
  const declared = new Set(
    actions.flatMap((action) =>
      WAYS.filter((way) => action.ways[way]).map((way) => `${action.identifier.toLowerCase()}:${way}`),
    ),
  );
  const roleIdentifiers = new Set([own.index, ...roles.map((role) => role.identifier.toLowerCase())]);
  for (const role of roles) {
    if (role.identifier.toLowerCase() === own.ban)
      throw new Error(`the Role "${role.identifier}" is set up by itself in the Application "${identifier}"`);
    for (const [actionIdentifier, ways] of Object.entries(role.actions))
      for (const way of ways)
        if (!isWay(way) || !declared.has(`${actionIdentifier.toLowerCase()}:${way}`))
          throw new Error(
            `the Role "${role.identifier}" permits "${actionIdentifier}:${way}", which isn't a declared way of a declared Action`,
          );
  }
  for (const account of previewAccounts)
    for (const role of account.roles)
      if (!roleIdentifiers.has(role.toLowerCase()))
        throw new Error(`the preview account "${account.identifier}" is given "${role}", which isn't a declared Role`);
};

/**
 * Sets up a sub-Application of an Application already set up (its parent: the one whose site people sign in on, the
 * domain's account site), once (running it again changes nothing): the Application, owned by the parent's owner, made
 * a sub-Application of it, so a person's sign-in there works here (`may`); its Actions and their ways; each declared
 * Role (`<rolePrefix>-index`, the Index Role, among them) permitting exactly the declared ways of the declared
 * Actions it lists; the Ban Role (`<rolePrefix>-ban`) prohibiting every declared way and given by the parent's Ban Punishment, so an account banned there
 * can't use it; every account given the Index Role (accounts made later get it on sign-up, `createAccount`); the
 * languages it speaks; and off production (`server.application.branch` not `index`) the preview accounts, made when
 * missing, with their Roles. What it doesn't declare stays (Roles and Actions defined in Account Settings, accounts'
 * other Roles). A Role's identifier is unique across every Application, so its Index and Ban Roles carry its
 * `rolePrefix` (Index and Ban Roles it had under other identifiers, `index` and `ban` or as 0018 renamed them, are
 * renamed). It writes nothing when the declaration is wrong, and throws: a Role permitting an undeclared way, a
 * preview account given an undeclared Role, a Role identifier another Application has, a parent not set up, an
 * Application of another owner or of another parent.
 *
 * @example
 * await setUpSubApplication(server, {
 *   identifier: "luis-pires-decor-platform-web-application",
 *   parentIdentifier: "luis-pires-decor-web-application",
 *   rolePrefix: "platform",
 *   actions: [{ identifier: "job", ways: { read: { requiresAuthentication: false } } }],
 *   roles: [{ identifier: "manufacturer", actions: { job: ["read"] } }],
 *   languages: ["pt"],
 *   previewAccounts: [{ name: "Manufacturer", identifier: "manufacturer", email: "administration+manufacturer@sharadox.com", roles: ["manufacturer"] }],
 * }); // { applicationId }
 */
export async function setUpSubApplication(
  server: AccountServer,
  declaration: SubApplicationSetUp,
): Promise<{ applicationId: string }> {
  const { identifier, parentIdentifier, actions, roles, languages = [], previewAccounts = [] } = declaration;
  checkDeclaration(declaration);
  const own = ownRoles(declaration);
  for (const language of languages)
    if (!(await addLanguage(server.database, { identifier: language })).added)
      throw new Error(`the Application "${identifier}" declares "${language}", which isn't a BCP 47 language`);
  const prepared = await inTransaction(server.database, async (transaction) => {
    const parent = await transaction
      .selectFrom("application")
      .select(["id", "owner_account_id"])
      .where(identifierIs("identifier", parentIdentifier))
      .executeTakeFirst();
    if (!parent) throw new Error(`the parent Application "${parentIdentifier}" is not set up`);
    await transaction
      .insertInto("application")
      .values({ identifier, owner_account_id: parent.owner_account_id })
      .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
      .execute();
    const application = await transaction
      .selectFrom("application")
      .leftJoin("sub_application", "sub_application.application_id", "application.id")
      .select(["application.id", "application.owner_account_id", "sub_application.parent_application_id"])
      .where(identifierIs("application.identifier", identifier))
      .executeTakeFirstOrThrow();
    if (application.owner_account_id !== parent.owner_account_id)
      throw new Error(`the Application "${identifier}" has another owner`);
    if (application.parent_application_id === null)
      await transaction
        .insertInto("sub_application")
        .values({ application_id: application.id, parent_application_id: parent.id })
        .execute();
    else if (application.parent_application_id !== parent.id)
      throw new Error(`the Application "${identifier}" is a sub-Application of another`);
    const actionRows =
      actions.length === 0
        ? []
        : await transaction
            .insertInto("action")
            .values(actions.map((action) => ({ application_id: application.id, identifier: action.identifier })))
            .onConflict((conflict) =>
              conflict.expression(identifierConflict("application_id")).doUpdateSet({ application_id: application.id }),
            )
            .returning(["id", "identifier"])
            .execute();
    const actionIds = new Map(actionRows.map((row) => [row.identifier.toLowerCase(), row.id]));
    // A Ban Role set up before Role identifiers were unique everywhere: `ban`, or as 0018 renamed it.
    await transaction
      .updateTable("role")
      .set({ identifier: own.ban })
      .where("application_id", "=", application.id)
      .where(sql<boolean>`lower(identifier) in ('ban', lower(${`${identifier}-ban`.slice(0, 100)}))`)
      .where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom("role as own").select("own.id").where(identifierIs("own.identifier", own.ban)))),
      )
      .execute();
    const ban = await findOrCreateRole(transaction, { applicationId: application.id, identifier: own.ban });
    const roleIds = new Map<string, string>([
      [own.index, await findOrCreateIndexRole(transaction, { applicationId: application.id, identifier: own.index })],
    ]);
    for (const role of roles)
      if (role.identifier.toLowerCase() !== own.index)
        roleIds.set(
          role.identifier.toLowerCase(),
          await findOrCreateRole(transaction, { applicationId: application.id, identifier: role.identifier }),
        );
    const permitted = new Map<string, Set<string>>(
      roles.map((role) => [
        role.identifier.toLowerCase(),
        new Set(
          Object.entries(role.actions).flatMap(([action, ways]) => ways.map((way) => `${action.toLowerCase()}:${way}`)),
        ),
      ]),
    );
    for (const action of actions) {
      const actionId = actionIds.get(action.identifier.toLowerCase())!;
      await setActionWays(transaction, actionId, action.ways);
      for (const way of WAYS.filter((candidate) => action.ways[candidate])) {
        const tables = wayTables(way);
        const { id: actionWayId } = await transaction
          .selectFrom(tables.action)
          .select("id")
          .where("action_id", "=", actionId)
          .executeTakeFirstOrThrow();
        await setRoleWay(transaction, { roleId: ban, way, actionWayId, effect: "prohibition" });
        for (const [role, roleId] of roleIds) {
          if (permitted.get(role)?.has(`${action.identifier.toLowerCase()}:${way}`))
            await setRoleWay(transaction, { roleId, way, actionWayId, effect: "permission" });
          else
            await transaction
              .deleteFrom(tables.roleAction)
              .where("role_id", "=", roleId)
              .where(tables.actionColumn, "=", actionWayId)
              .execute();
        }
      }
    }
    // The parent's Ban gives this Ban Role too.
    const banPunishment = await transaction
      .selectFrom("punishment")
      .select("id")
      .where("application_id", "=", parent.id)
      .where(identifierIs("identifier", BAN_PUNISHMENT))
      .executeTakeFirst();
    if (banPunishment)
      await transaction
        .insertInto("punishment_role")
        .values({ punishment_id: banPunishment.id, role_id: ban })
        .onConflict((conflict) => conflict.columns(["punishment_id", "role_id"]).doNothing())
        .execute();
    const index = roleIds.get(own.index)!;
    await transaction
      .insertInto("account_role")
      .columns(["account_id", "role_id"])
      .expression((expression) =>
        expression.selectFrom("account").select(["account.id", expression.val(index).as("role_id")]),
      )
      .onConflict((conflict) => conflict.columns(["account_id", "role_id"]).doNothing())
      .execute();
    if (server.application.branch !== "index")
      for (const account of previewAccounts) {
        const accountId = await findOrCreatePreparedAccount(transaction, {
          account,
          what: `the preview account "${account.identifier}"`,
          applicationIdentifier: parentIdentifier,
        });
        for (const role of [own.index, ...account.roles])
          await transaction
            .insertInto("account_role")
            .values({ account_id: accountId, role_id: roleIds.get(role.toLowerCase())! })
            .onConflict((conflict) => conflict.columns(["account_id", "role_id"]).doNothing())
            .execute();
      }
    return { applicationId: application.id };
  });
  await setApplicationLanguages(server.database, { applicationId: prepared.applicationId, languages });
  return prepared;
}
