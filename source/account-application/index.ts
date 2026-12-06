import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AccountAction } from "@sharadox/account-web-library/account-application/type";
import { setApplicationLanguages } from "@sharadox/account-web-library/application-language";
import { INDEX_AUTHORIZATION_GROUP } from "@sharadox/account-web-library/authorization-group";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";

/**
 * Each Action the account system's shared Actions of earlier versions became: one Action per operation, named after it
 * (a two-step flow is one Action, `contact-addition`), with the same requirement of a recent Authentication. Setting
 * the Application up gives each new one the grants and the Accesses of the one it came from, once.
 */
export const REPLACED_ACCOUNT_ACTIONS: Readonly<Record<string, readonly string[]>> = {
  "account-read": [
    "account-read",
    "account-language-read",
    "identifier-availability",
    "avatar-read",
    "authentication-method-list",
    "access-list",
    "communication-list",
    "communication-setting-list",
    "authorization-group-membership-list",
    "application-list",
    "application-detail",
    "application-language-list",
    "application-account-list",
    "rule-list",
    "punishment-list",
    "punishment-review-list",
  ],
  "authentication-method-change": [
    "authentication-method-requirement",
    "authenticator-application-addition",
    "authenticator-application-removal",
  ],
  "access-deletion": ["access-deletion", "access-deletion-all"],
  "notification-management": ["communication-read", "communication-deletion"],
  "communication-management": ["communication-disabling", "communication-enabling"],
  "avatar-change": ["avatar-change", "avatar-removal"],
  "application-management": [
    "application-creation",
    "application-deletion",
    "application-address-addition",
    "application-address-removal",
    "application-secret-creation",
    "application-secret-removal",
    "application-language-change",
    "action-definition",
    "action-deletion",
    "authorization-group-creation",
    "authorization-group-deletion",
    "authorization-group-grant",
    "authorization-group-revocation",
    "authorization-group-member-addition",
    "authorization-group-member-removal",
    "rule-definition",
    "rule-deletion",
    "punishment-issue",
    "punishment-lifting",
    "punishment-review-decision",
  ],
};

const REQUIRING_AUTHENTICATION = new Set(["authentication-method-change", "application-management"]);

/**
 * The account system's own Actions, one per operation and named after it, defined in the server's Application and
 * granted by its Index Authorization Group, so an Access with specific Authorizations can be limited to some of them
 * like any Application's Actions.
 */
export const ACCOUNT_ACTIONS: readonly AccountAction[] = [
  ...Object.entries(REPLACED_ACCOUNT_ACTIONS).flatMap(([old, successors]) =>
    successors.map((identifier) => ({ identifier, requiresAuthentication: REQUIRING_AUTHENTICATION.has(old) })),
  ),
  { identifier: "account-name-change", requiresAuthentication: false },
  { identifier: "account-language-change", requiresAuthentication: false },
  { identifier: "identifier-change", requiresAuthentication: true },
  { identifier: "contact-addition", requiresAuthentication: true },
  { identifier: "contact-removal", requiresAuthentication: true },
  { identifier: "access-creation", requiresAuthentication: true },
  { identifier: "account-deletion", requiresAuthentication: true },
  { identifier: "application-account-deletion", requiresAuthentication: true },
  { identifier: "account-export", requiresAuthentication: false },
  { identifier: "punishment-review-request", requiresAuthentication: false },
  { identifier: "ban-read", requiresAuthentication: false },
  { identifier: "sign-out", requiresAuthentication: false },
  { identifier: "account-addition", requiresAuthentication: false },
];

/** The Actions an account under a Ban may still do: its one screen. */
export const BANNED_ACCOUNT_ACTIONS: readonly string[] = [
  "account-deletion",
  "punishment-review-request",
  "sign-out",
  "account-addition",
  "ban-read",
];

/**
 * Sets up the server's own Application (`server.application.identifier`), once (running it again changes nothing): created
 * for `ownerAccountId` if missing, with `ACCOUNT_ACTIONS` all granted to its Index Authorization Group, every
 * existing account in that group, and the languages it speaks (`server.application.languages`, English always; throws
 * on one that isn't BCP 47). Accounts created afterwards join through `createAccount`'s `applicationIdentifier` (the
 * Authentication flow passes `server.application.identifier`).
 *
 * @example
 * await setUpAccountApplication(server, { ownerAccountId }); // { applicationId }
 */
export async function setUpAccountApplication(
  server: AccountServer,
  { ownerAccountId }: { ownerAccountId: string },
): Promise<{ applicationId: string }> {
  const prepared = await server.database.transaction().execute(async (transaction) => {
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
      .insertInto("authorization_group")
      .values({ application_id: application.id, identifier: INDEX_AUTHORIZATION_GROUP })
      .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doNothing())
      .execute();
    const group = await transaction
      .selectFrom("authorization_group")
      .select("id")
      .where("application_id", "=", application.id)
      .where(identifierIs("identifier", INDEX_AUTHORIZATION_GROUP))
      .executeTakeFirstOrThrow();
    const before = await transaction
      .selectFrom("action")
      .select(["id", "identifier"])
      .where("application_id", "=", application.id)
      .execute();
    const actions = await transaction
      .insertInto("action")
      .values(ACCOUNT_ACTIONS.map(({ identifier }) => ({ application_id: application.id, identifier })))
      .onConflict((conflict) =>
        conflict.expression(identifierConflict("application_id")).doUpdateSet({ application_id: application.id }),
      )
      .returning(["id", "identifier"])
      .execute();
    const requiring = new Set(
      ACCOUNT_ACTIONS.filter(({ requiresAuthentication }) => requiresAuthentication).map(
        ({ identifier }) => identifier,
      ),
    );
    await transaction
      .insertInto("authentication_required_action")
      .values(actions.filter(({ identifier }) => requiring.has(identifier)).map(({ id }) => ({ action_id: id })))
      .onConflict((conflict) => conflict.column("action_id").doNothing())
      .execute();
    await transaction
      .deleteFrom("authentication_required_action")
      .where(
        "action_id",
        "in",
        actions.filter(({ identifier }) => !requiring.has(identifier)).map(({ id }) => id),
      )
      .execute();
    // Each new Action gets the grants and Accesses of the shared one it replaces, the first time only.
    const existed = new Set(before.map(({ identifier }) => identifier));
    for (const [old, successors] of Object.entries(REPLACED_ACCOUNT_ACTIONS)) {
      const replaced = before.find(({ identifier }) => identifier === old);
      if (!replaced) continue;
      for (const successor of actions.filter(
        ({ identifier }) => successors.includes(identifier) && !existed.has(identifier),
      )) {
        await transaction
          .insertInto("authorization_group_action")
          .columns(["authorization_group_id", "action_id"])
          .expression((expression) =>
            expression
              .selectFrom("authorization_group_action")
              .select(["authorization_group_id", expression.val(successor.id).as("action_id")])
              .where("action_id", "=", replaced.id),
          )
          .execute();
        await transaction
          .insertInto("access_action")
          .columns(["access_id", "action_id"])
          .expression((expression) =>
            expression
              .selectFrom("access_action")
              .select(["access_id", expression.val(successor.id).as("action_id")])
              .where("action_id", "=", replaced.id),
          )
          .execute();
      }
    }
    const kept = new Set(ACCOUNT_ACTIONS.map(({ identifier }) => identifier));
    const gone = before.filter(({ identifier }) => identifier in REPLACED_ACCOUNT_ACTIONS && !kept.has(identifier));
    if (gone.length > 0)
      await transaction
        .deleteFrom("action")
        .where(
          "id",
          "in",
          gone.map(({ id }) => id),
        )
        .execute();
    await transaction
      .insertInto("authorization_group_action")
      .values(actions.map(({ id }) => ({ authorization_group_id: group.id, action_id: id })))
      .onConflict((conflict) => conflict.columns(["authorization_group_id", "action_id"]).doNothing())
      .execute();
    await transaction
      .insertInto("account_authorization_group")
      .columns(["account_id", "authorization_group_id"])
      .expression((expression) =>
        expression.selectFrom("account").select(["account.id", expression.val(group.id).as("group_id")]),
      )
      .onConflict((conflict) => conflict.columns(["account_id", "authorization_group_id"]).doNothing())
      .execute();
    return { applicationId: application.id };
  });
  const languages = await setApplicationLanguages(server.database, {
    applicationId: prepared.applicationId,
    languages: server.application.languages ?? [],
  });
  if (!languages.set)
    throw new Error(`the Application "${server.application.identifier}" declares a language that isn't BCP 47`);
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
