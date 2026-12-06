import type { Kysely } from "kysely";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { BANNED_ACCOUNT_ACTIONS } from "@sharadox/account-web-library/account-application";
import type {
  AuthorizationAnswer,
  AuthorizationQuestion,
} from "@sharadox/account-web-library/authorization-check/type";
import { isRecentlyAuthenticated } from "@sharadox/account-web-library/access-authentication";
import { banState } from "@sharadox/account-web-library/ban-state";

/**
 * Whether an Access may do an Action, every condition at once:
 * 1. the Action exists (by its Application's key and its own);
 * 2. an Access given to an Application (Sign In with…) may do only that Application's Actions;
 * 3. one of the account's Authorization Groups grants it;
 * 4. the Access has no specific Authorizations, or the Action is among them;
 * 5. the account isn't under a Ban, unless the Action is one of its one screen (`BANNED_ACCOUNT_ACTIONS`);
 * 6. if the Action requires Authentication, the Access completed one in the last 10 minutes.
 *
 * @example
 * const answer = await may(database, { access, applicationIdentifier: "luis-pires-decor", actionIdentifier: "identifier-change" });
 * if (!answer.allowed && answer.reason === "authentication") askForAuthentication();
 */
export async function may(
  database: Kysely<AccountDatabase>,
  { access, applicationIdentifier, actionIdentifier, now = Date.now() }: AuthorizationQuestion,
): Promise<AuthorizationAnswer> {
  const action = await database
    .selectFrom("action")
    .innerJoin("application", "application.id", "action.application_id")
    .select((expression) => [
      "action.id",
      "action.application_id",
      expression
        .exists(
          expression
            .selectFrom("authentication_required_action")
            .select("authentication_required_action.id")
            .whereRef("authentication_required_action.action_id", "=", "action.id"),
        )
        .as("requires_authentication"),
      expression
        .exists(
          expression
            .selectFrom("account_authorization_group")
            .innerJoin(
              "authorization_group_action",
              "authorization_group_action.authorization_group_id",
              "account_authorization_group.authorization_group_id",
            )
            .select("account_authorization_group.id")
            .where("account_authorization_group.account_id", "=", access.accountId)
            .whereRef("authorization_group_action.action_id", "=", "action.id"),
        )
        .as("granted"),
    ])
    .where(identifierIs("application.identifier", applicationIdentifier))
    .where(identifierIs("action.identifier", actionIdentifier))
    .executeTakeFirst();
  if (!action) return { allowed: false, reason: "action" };
  if (access.applicationId !== null && access.applicationId !== action.application_id)
    return { allowed: false, reason: "authorization" };
  if (!action.granted) return { allowed: false, reason: "authorization" };
  if (access.actionIds.length > 0 && !access.actionIds.includes(action.id))
    return { allowed: false, reason: "authorization" };
  if (
    !BANNED_ACCOUNT_ACTIONS.includes(actionIdentifier) &&
    (await banState(database, { accountId: access.accountId, now })).banned
  )
    return { allowed: false, reason: "ban" };
  if (action.requires_authentication && !isRecentlyAuthenticated(access, now))
    return { allowed: false, reason: "authentication" };
  return { allowed: true };
}
