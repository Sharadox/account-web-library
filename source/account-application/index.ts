import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AccountAction } from "@sharadox/account-web-library/account-application/type";
import { INDEX_AUTHORIZATION_GROUP } from "@sharadox/account-web-library/authorization-group";

/**
 * The account system's own Actions, defined in the server's Application and granted by its Index Authorization
 * Group, so an Access with specific Authorizations can be limited to some of them like any Application's Actions.
 */
export const ACCOUNT_ACTIONS: readonly AccountAction[] = [
  { key: "account-read", requiresAuthentication: false },
  { key: "account-name-change", requiresAuthentication: false },
  { key: "identifier-change", requiresAuthentication: true },
  { key: "contact-addition", requiresAuthentication: true },
  { key: "contact-removal", requiresAuthentication: true },
  { key: "authentication-method-change", requiresAuthentication: true },
  { key: "access-creation", requiresAuthentication: true },
  { key: "access-deletion", requiresAuthentication: false },
  { key: "account-deletion", requiresAuthentication: true },
  { key: "account-export", requiresAuthentication: false },
  { key: "notification-management", requiresAuthentication: false },
  { key: "communication-management", requiresAuthentication: false },
  { key: "avatar-change", requiresAuthentication: false },
  { key: "application-management", requiresAuthentication: true },
  { key: "penalty-review-request", requiresAuthentication: false },
  { key: "ban-read", requiresAuthentication: false },
  { key: "sign-out", requiresAuthentication: false },
  { key: "account-addition", requiresAuthentication: false },
];

/** The Actions an account under a Ban may still do: its one screen. */
export const BANNED_ACCOUNT_ACTIONS: readonly string[] = [
  "account-deletion",
  "penalty-review-request",
  "sign-out",
  "account-addition",
  "ban-read",
];

/**
 * Sets up the server's own Application (`server.application.key`), once (running it again changes nothing): created
 * for `ownerAccountId` if missing, with `ACCOUNT_ACTIONS` all granted to its Index Authorization Group, and every
 * existing account in that group. Accounts created afterwards join through `createAccount`'s `applicationKey` (the
 * Authentication flow passes `server.application.key`).
 *
 * @example
 * await setUpAccountApplication(server, { ownerAccountId }); // { applicationId }
 */
export async function setUpAccountApplication(
  server: AccountServer,
  { ownerAccountId }: { ownerAccountId: string },
): Promise<{ applicationId: string }> {
  return server.database.transaction().execute(async (transaction) => {
    await transaction
      .insertInto("application")
      .values({ key: server.application.key, owner_account_id: ownerAccountId })
      .onConflict((conflict) => conflict.column("key").doNothing())
      .execute();
    const application = await transaction
      .selectFrom("application")
      .select("id")
      .where("key", "=", server.application.key)
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("authorization_group")
      .values({ application_id: application.id, key: INDEX_AUTHORIZATION_GROUP })
      .onConflict((conflict) => conflict.columns(["application_id", "key"]).doNothing())
      .execute();
    const group = await transaction
      .selectFrom("authorization_group")
      .select("id")
      .where("application_id", "=", application.id)
      .where("key", "=", INDEX_AUTHORIZATION_GROUP)
      .executeTakeFirstOrThrow();
    const actions = await transaction
      .insertInto("action")
      .values(
        ACCOUNT_ACTIONS.map(({ key, requiresAuthentication }) => ({
          application_id: application.id,
          key,
          requires_authentication: requiresAuthentication,
        })),
      )
      .onConflict((conflict) =>
        conflict
          .columns(["application_id", "key"])
          .doUpdateSet((update) => ({ requires_authentication: update.ref("excluded.requires_authentication") })),
      )
      .returning("id")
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
}
