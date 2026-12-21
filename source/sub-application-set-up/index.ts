import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { SubApplicationSetUp } from "@sharadox/account-web-library/sub-application-set-up/type";
import { BAN_PUNISHMENT, BAN_ROLE } from "@sharadox/account-web-library/account-application";
import { setActionWays } from "@sharadox/account-web-library/action";
import { setApplicationLanguages } from "@sharadox/account-web-library/application-language";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import { addLanguage } from "@sharadox/account-web-library/language-add";
import { findOrCreatePreparedAccount } from "@sharadox/account-web-library/prepared-account";
import { INDEX_ROLE, findOrCreateRole, setRoleWay } from "@sharadox/account-web-library/role";
import { WAYS, isWay, wayTables } from "@sharadox/account-web-library/way";

/** Throws on a declaration that can't be set up, before anything is written. */
const checkDeclaration = ({ identifier, actions, roles, previewAccounts = [] }: SubApplicationSetUp) => {
  const declared = new Set(
    actions.flatMap((action) =>
      WAYS.filter((way) => action.ways[way]).map((way) => `${action.identifier.toLowerCase()}:${way}`),
    ),
  );
  const roleIdentifiers = new Set([INDEX_ROLE, ...roles.map((role) => role.identifier.toLowerCase())]);
  for (const role of roles) {
    if (role.identifier.toLowerCase() === BAN_ROLE)
      throw new Error(`the Role "${BAN_ROLE}" is set up by itself in the Application "${identifier}"`);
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
 * Role (`index`, the Index Role, among them) permitting exactly the declared ways of the declared Actions it lists;
 * the Ban Role prohibiting every declared way and given by the parent's Ban Punishment, so an account banned there
 * can't use it; every account given the Index Role (accounts made later get it on sign-up, `createAccount`); the
 * languages it speaks; and off production (`server.application.branch` not `index`) the preview accounts, made when
 * missing, with their Roles. What it doesn't declare stays (Roles and Actions defined in Account Settings, accounts'
 * other Roles). It writes nothing when the declaration is wrong, and throws: a Role permitting an undeclared way, a
 * preview account given an undeclared Role, a parent not set up, an Application of another owner or of another parent.
 *
 * @example
 * await setUpSubApplication(server, {
 *   identifier: "luis-pires-decor-platform-web-application",
 *   parentIdentifier: "luis-pires-decor-web-application",
 *   actions: [{ identifier: "job", ways: { read: { requiresAuthentication: false } } }],
 *   roles: [{ identifier: "upholsterer", actions: { job: ["read"] } }],
 *   languages: ["pt"],
 *   previewAccounts: [{ name: "Upholsterer", identifier: "upholsterer", email: "administration+upholsterer@sharadox.com", roles: ["upholsterer"] }],
 * }); // { applicationId }
 */
export async function setUpSubApplication(
  server: AccountServer,
  declaration: SubApplicationSetUp,
): Promise<{ applicationId: string }> {
  const { identifier, parentIdentifier, actions, roles, languages = [], previewAccounts = [] } = declaration;
  checkDeclaration(declaration);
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
    const ban = await findOrCreateRole(transaction, { applicationId: application.id, identifier: BAN_ROLE });
    const roleIds = new Map<string, string>();
    for (const role of [{ identifier: INDEX_ROLE, actions: {} }, ...roles])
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
    const index = roleIds.get(INDEX_ROLE)!;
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
        for (const role of [INDEX_ROLE, ...account.roles])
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
