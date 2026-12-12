import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AccountAction, AccountActionWay } from "@sharadox/account-web-library/account-application/type";
import { setActionWays } from "@sharadox/account-web-library/action";
import { setApplicationLanguages } from "@sharadox/account-web-library/application-language";
import { addLanguage } from "@sharadox/account-web-library/language-add";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import { INDEX_ROLE, setRoleWay } from "@sharadox/account-web-library/role";
import { WAYS } from "@sharadox/account-web-library/way";

/**
 * The identifier of the Ban Role the server's Application is set up with: a Role like any other, prohibiting every way
 * but `BAN_EXCEPTIONS`. Nothing else in the account system treats it apart: Roles, Permissions and Prohibitions decide.
 */
export const BAN_ROLE = "ban";

/** The identifier of the Ban Punishment the server's Application is set up with (it gives the Ban Role while issued). */
export const BAN_PUNISHMENT = "ban";

const free = { requiresAuthentication: false } as const;
const authenticated = { requiresAuthentication: true } as const;

/**
 * The account system's own Actions: things, by noun identifiers, each done in some of the four ways with the
 * requirement of a recent Authentication per way. They are defined in the server's Application, permitted by its
 * Index Role, so an Access with specific Authorizations can be limited to some ways like any Application's Actions.
 */
export const ACCOUNT_ACTIONS: readonly AccountAction[] = [
  { identifier: "access", ways: { create: authenticated, read: free, delete: free } },
  { identifier: "access-type", ways: { write: authenticated } },
  { identifier: "account", ways: { read: free, delete: authenticated } },
  { identifier: "account-export", ways: { read: free } },
  { identifier: "account-language", ways: { read: free, write: free } },
  { identifier: "account-name", ways: { write: free } },
  { identifier: "account-punishment", ways: { read: free } },
  { identifier: "account-role", ways: { read: free } },
  { identifier: "action", ways: { write: authenticated, delete: authenticated } },
  { identifier: "application", ways: { create: authenticated, read: free, delete: authenticated } },
  { identifier: "application-account", ways: { read: free, delete: authenticated } },
  { identifier: "application-address", ways: { create: authenticated, delete: authenticated } },
  { identifier: "application-language", ways: { read: free, write: authenticated } },
  { identifier: "application-secret", ways: { create: authenticated, delete: authenticated } },
  { identifier: "authentication-method", ways: { read: free } },
  { identifier: "authentication-method-requirement", ways: { write: authenticated } },
  { identifier: "authenticator-application", ways: { create: authenticated, delete: authenticated } },
  { identifier: "authorization", ways: { read: free } },
  { identifier: "avatar", ways: { read: free, write: free, delete: free } },
  { identifier: "communication", ways: { read: free, write: free, delete: free } },
  { identifier: "communication-setting", ways: { read: free, write: free } },
  { identifier: "contact", ways: { create: authenticated, delete: authenticated } },
  { identifier: "identifier", ways: { write: authenticated } },
  { identifier: "identifier-availability", ways: { read: free } },
  { identifier: "issued-punishment", ways: { create: authenticated, read: free, delete: authenticated } },
  { identifier: "punishment", ways: { create: authenticated, delete: authenticated } },
  { identifier: "punishment-review", ways: { create: free, read: free } },
  { identifier: "punishment-review-decision", ways: { create: authenticated } },
  { identifier: "punishment-role", ways: { create: authenticated, delete: authenticated } },
  { identifier: "role", ways: { create: authenticated, delete: authenticated } },
  { identifier: "role-action", ways: { write: authenticated, delete: authenticated } },
  { identifier: "role-assignment", ways: { create: authenticated, delete: authenticated } },
  { identifier: "rule", ways: { read: free, write: authenticated, delete: authenticated } },
  { identifier: "rule-punishment", ways: { write: authenticated, delete: authenticated } },
  { identifier: "sign-in", ways: { delete: free } },
];

/**
 * The ways the Ban Role doesn't prohibit: an account under a Ban still sees its Punishments, asks for a Punishment
 * Review, downloads its data, reads and changes its Communication settings, signs out, deletes its account, and reads
 * what it may do (its Authorizations: every way's answer, so a program disables what it may not, as the screens do).
 */
export const BAN_EXCEPTIONS: readonly AccountActionWay[] = [
  { actionIdentifier: "account-punishment", way: "read" },
  { actionIdentifier: "punishment-review", way: "create" },
  { actionIdentifier: "sign-in", way: "delete" },
  { actionIdentifier: "account", way: "delete" },
  { actionIdentifier: "account-export", way: "read" },
  { actionIdentifier: "communication-setting", way: "read" },
  { actionIdentifier: "communication-setting", way: "write" },
  { actionIdentifier: "authorization", way: "read" },
];

/** Actions of earlier versions of the server's Application that setting it up deletes when it finds them. */
export const OBSOLETE_ACCOUNT_ACTIONS: readonly string[] = ["account-addition"];

/** A Role of the Application, made if missing. */
const ensureRole = async (database: Kysely<AccountDatabase>, applicationId: string, identifier: string) => {
  await database
    .insertInto("role")
    .values({ application_id: applicationId, identifier })
    .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doNothing())
    .execute();
  return (
    await database
      .selectFrom("role")
      .select("id")
      .where("application_id", "=", applicationId)
      .where(identifierIs("identifier", identifier))
      .executeTakeFirstOrThrow()
  ).id;
};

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
    const index = await ensureRole(transaction, application.id, INDEX_ROLE);
    const ban = await ensureRole(transaction, application.id, BAN_ROLE);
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
