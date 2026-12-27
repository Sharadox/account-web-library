import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import {
  BAN_ROLE,
  BAN_PUNISHMENT,
  ACCOUNT_ACTIONS,
  BAN_EXCEPTIONS,
  OBSOLETE_ACCOUNT_ACTIONS,
} from "@sharadox/account-web-library/account-application-identifier";
import { setActionWays } from "@sharadox/account-web-library/action";
import { setApplicationLanguages } from "@sharadox/account-web-library/application-language";
import { addLanguage } from "@sharadox/account-web-library/language-add";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import { INDEX_ROLE, findOrCreateIndexRole, findOrCreateRole, setRoleWay } from "@sharadox/account-web-library/role";
import { WAYS } from "@sharadox/account-web-library/way";

export { BAN_ROLE, BAN_PUNISHMENT, ACCOUNT_ACTIONS, BAN_EXCEPTIONS, OBSOLETE_ACCOUNT_ACTIONS };

const banExcepted = new Set(BAN_EXCEPTIONS.map(({ actionIdentifier, way }) => `${actionIdentifier}:${way}`));

/**
 * Sets up the server's own Application (`server.application.identifier`), once (running it again changes nothing):
 * created for `ownerAccountId` if missing, with `ACCOUNT_ACTIONS` and their ways (those of `OBSOLETE_ACCOUNT_ACTIONS`
 * deleted), its Index Role permitting every way, every existing account given it, the Ban Role prohibiting every way
 * but `BAN_EXCEPTIONS`, the Ban Punishment giving the Ban Role, and the languages it speaks
 * (`server.application.languages`, English always; each added to the account system when it hasn't it yet,
 * `addLanguage`; throws on one that isn't BCP 47). Accounts created afterwards get the Index Role through
 * `createAccount`'s `applicationIdentifier` (the Authentication flow passes `server.application.identifier`).
 *
 * @example
 * await setUpAccountApplication(server, { ownerAccountId }); // { applicationId }
 */
export async function setUpAccountApplication(
  server: AccountServer,
  { ownerAccountId }: { ownerAccountId: string },
): Promise<{ applicationId: string }> {
  const declared = server.application.languages ?? [];
  for (const identifier of declared)
    if (!(await addLanguage(server.database, { identifier })).added)
      throw new Error(
        `the Application "${server.application.identifier}" declares "${identifier}", which isn't a BCP 47 language`,
      );
  const prepared = await inTransaction(server.database, async (transaction) => {
    await transaction
      .insertInto("application")
      .values({ identifier: server.application.identifier, owner_account_id: ownerAccountId })
      .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
      .execute();
    const application = await transaction
      .selectFrom("application")
      .select("id")
      .where(identifierIs("identifier", server.application.identifier))
      .executeTakeFirstOrThrow();
    await transaction
      .deleteFrom("action")
      .where("application_id", "=", application.id)
      .where("identifier", "in", [...OBSOLETE_ACCOUNT_ACTIONS])
      .execute();
    const index = await findOrCreateIndexRole(transaction, { applicationId: application.id, identifier: INDEX_ROLE });
    const ban = await findOrCreateRole(transaction, { applicationId: application.id, identifier: BAN_ROLE });
    const actions = await transaction
      .insertInto("action")
      .values(ACCOUNT_ACTIONS.map(({ identifier }) => ({ application_id: application.id, identifier })))
      .onConflict((conflict) =>
        conflict.expression(identifierConflict("application_id")).doUpdateSet({ application_id: application.id }),
      )
      .returning(["id", "identifier"])
      .execute();
    for (const { identifier, ways } of ACCOUNT_ACTIONS) {
      const actionId = actions.find((action) => action.identifier.toLowerCase() === identifier)!.id;
      await setActionWays(transaction, actionId, ways);
      for (const way of WAYS.filter((candidate) => ways[candidate])) {
        const { id: actionWayId } = await transaction
          .selectFrom(`action_${way}` as "action_create")
          .select("id")
          .where("action_id", "=", actionId)
          .executeTakeFirstOrThrow();
        await setRoleWay(transaction, { roleId: index, way, actionWayId, effect: "permission" });
        if (!banExcepted.has(`${identifier}:${way}`))
          await setRoleWay(transaction, { roleId: ban, way, actionWayId, effect: "prohibition" });
      }
    }
    await transaction
      .insertInto("punishment")
      .values({ application_id: application.id, identifier: BAN_PUNISHMENT })
      .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doNothing())
      .execute();
    const punishment = await transaction
      .selectFrom("punishment")
      .select("id")
      .where("application_id", "=", application.id)
      .where(identifierIs("identifier", BAN_PUNISHMENT))
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("punishment_role")
      .values({ punishment_id: punishment.id, role_id: ban })
      .onConflict((conflict) => conflict.columns(["punishment_id", "role_id"]).doNothing())
      .execute();
    await transaction
      .insertInto("account_role")
      .columns(["account_id", "role_id"])
      .expression((expression) =>
        expression.selectFrom("account").select(["account.id", expression.val(index).as("role_id")]),
      )
      .onConflict((conflict) => conflict.columns(["account_id", "role_id"]).doNothing())
      .execute();
    return { applicationId: application.id };
  });
  // Every language it declares is one the account system has (added with the translations the site brings).
  await setApplicationLanguages(server.database, { applicationId: prepared.applicationId, languages: declared });
  return prepared;
}

/**
 * The id of the server's own Application (`server.application.identifier`, without regard to case): every Access a
 * Sign In here creates belongs to it. Throws when it isn't set up yet (`setUpAccountApplication`).
 *
 * @example
 * const applicationId = await serverApplicationId(server);
 */
export async function serverApplicationId(server: AccountServer): Promise<string> {
  const application = await server.database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", server.application.identifier))
    .executeTakeFirst();
  if (!application)
    throw new Error(`the Application "${server.application.identifier}" is not set up: run setUpAccountApplication`);
  return application.id;
}
