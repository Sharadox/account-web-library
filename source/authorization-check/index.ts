import type { Kysely } from "kysely";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  AuthorizationAnswer,
  AuthorizationQuestion,
} from "@sharadox/account-web-library/authorization-check/type";
import { isRecentlyAuthenticated } from "@sharadox/account-web-library/access-authentication";
import { accountRoles } from "@sharadox/account-web-library/account-role";
import { wayTables } from "@sharadox/account-web-library/way";

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

/**
 * Whether an Access may do a way of an Action, in order:
 * 1. the Action exists in the Application, in that way (`action`);
 * 2. the Access belongs to that Application, or it is a person's sign-in (`human`) of its parent when the Application
 *    is a sub-Application (one sign-in on the domain's account site works on every application of the domain; an
 *    artificial-intelligence or Application Access works only in its own), and if it has specific Authorizations the
 *    way is among them (`authorization`);
 * 3. among the Roles the account has in the Application of the Action (by hand, the Index Role included, and by its issued Punishments in force),
 *    any that prohibits the way refuses it (`prohibition`), whatever another permits; none that permits it refuses it
 *    (`authorization`);
 * 4. a way that requires Authentication needs one completed on the Access in the last 10 minutes (`authentication`).
 *
 * @example
 * const answer = await may(database, { access, applicationIdentifier: "luis-pires-decor", actionIdentifier: "identifier", way: "write" });
 * if (!answer.allowed && answer.reason === "authentication") askForAuthentication();
 */
export async function may(
  database: Kysely<AccountDatabase>,
  { access, applicationIdentifier, actionIdentifier, way, now = Date.now() }: AuthorizationQuestion,
): Promise<AuthorizationAnswer> {
  const tables = wayTables(way);
  const action = await database
    .selectFrom(tables.action)
    .innerJoin("action", "action.id", `${tables.action}.action_id`)
    .innerJoin("application", "application.id", "action.application_id")
    .leftJoin("sub_application", "sub_application.application_id", "action.application_id")
    .select((expression) => [
      "sub_application.parent_application_id",
      `${tables.action}.id as action_way_id`,
      "action.id as action_id",
      "action.application_id",
      expression
        .exists(
          expression
            .selectFrom(tables.authenticationRequired)
            .select(`${tables.authenticationRequired}.id`)
            .whereRef(`${tables.authenticationRequired}.${tables.actionColumn}`, "=", `${tables.action}.id`),
        )
        .$castTo<boolean>()
        .as("requires_authentication"),
    ])
    .where(identifierIs("application.identifier", applicationIdentifier))
    .where(identifierIs("action.identifier", actionIdentifier))
    .executeTakeFirst();
  if (!action) return { allowed: false, reason: "action" };
  const ownApplication = access.applicationId === action.application_id;
  const signedInOnParent = access.type === "human" && access.applicationId === action.parent_application_id;
  if (!ownApplication && !signedInOnParent) return { allowed: false, reason: "authorization" };
  if (
    access.authorizations.length > 0 &&
    !access.authorizations.some(
      (authorization) => authorization.actionId === action.action_id && authorization.way === way,
    )
  )
    return { allowed: false, reason: "authorization" };
  const roles = await accountRoles(database, {
    accountId: access.accountId,
    applicationId: action.application_id,
    now,
  });
  const links = await database
    .selectFrom(tables.roleAction)
    .select((expression) => [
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
    .where(tables.actionColumn, "=", action.action_way_id)
    .where("role_id", "in", [...roles.map(({ id }) => id), NO_ID])
    .execute();
  if (links.some(({ prohibited }) => prohibited)) return { allowed: false, reason: "prohibition" };
  if (links.length === 0) return { allowed: false, reason: "authorization" };
  if (action.requires_authentication && !isRecentlyAuthenticated(access, now))
    return { allowed: false, reason: "authentication" };
  return { allowed: true };
}
