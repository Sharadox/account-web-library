import { sql, type Kysely } from "kysely";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  AuthorizationAnswer,
  AuthorizationQuestion,
  AuthorizationQuestions,
} from "@sharadox/account-web-library/authorization-check/type";
import { isRecentlyAuthenticated } from "@sharadox/account-web-library/access-authentication";
import { accountRoles } from "@sharadox/account-web-library/account-role";
import { WAYS, wayTables } from "@sharadox/account-web-library/way";

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

/**
 * Whether an Access may do a way of an Action, in order:
 * 1. the Action exists in the Application, in that way (`action`);
 * 2. the Access may do Actions at all (not `noAction`: an Application's own from `client_credentials`), belongs to that Application, or it is a person's sign-in (`human`) of its parent when the Application
 *    is a sub-Application (one sign-in on the domain's account site works on every application of the domain; an
 *    artificial-intelligence or Application Access works only in its own), and if it has specific Authorizations the
 *    way is among them (`authorization`);
 * 3. the Application isn't closed (`application_closed`: not open yet), or the account holds its entry Role
 *    (`role_entry`, among the Roles below: its owner, the test accounts off production, those the owner lets in), else
 *    `closed`, with nothing more (read with the Actions, once per call);
 * 4. among the Roles the account has in the Application of the Action (by hand, the Index Role included, and by its issued Punishments in force),
 *    any that prohibits the way refuses it (`prohibition`), whatever another permits; none that permits it refuses it
 *    (`authorization`);
 * 5. a way that requires Authentication needs one completed on the Access in the last 10 minutes (`authentication`).
 *
 * @example
 * const answer = await may(database, { access, applicationIdentifier: "luis-pires-decor", actionIdentifier: "identifier", way: "write" });
 * if (!answer.allowed && answer.reason === "authentication") askForAuthentication();
 */
export async function may(
  database: Kysely<AccountDatabase>,
  { access, applicationIdentifier, actionIdentifier, way, now = Date.now() }: AuthorizationQuestion,
): Promise<AuthorizationAnswer> {
  const [answer] = await mayEach(database, { access, applicationIdentifier, ways: [{ actionIdentifier, way }], now });
  return answer!;
}

/**
 * Whether an Access may do each of several ways of an Application's Actions, answered as `may` answers each, in its
 * order, asked together: one read of the Actions and one of the Roles' links for each of the four ways asked, and one
 * of the account's Roles, however many are asked (a menu asks every area's way at once).
 *
 * @example
 * const [read, write] = await mayEach(database, {
 *   access,
 *   applicationIdentifier: "luis-pires-decor",
 *   ways: [{ actionIdentifier: "job", way: "read" }, { actionIdentifier: "job", way: "write" }],
 * });
 */
export async function mayEach(
  database: Kysely<AccountDatabase>,
  { access, applicationIdentifier, ways, now = Date.now() }: AuthorizationQuestions,
): Promise<AuthorizationAnswer[]> {
  const asked = WAYS.filter((way) => ways.some((one) => one.way === way));
  const actions = new Map(
    await Promise.all(
      asked.map(async (way) => {
        const tables = wayTables(way);
        const rows = await database
          .selectFrom(tables.action)
          .innerJoin("action", "action.id", `${tables.action}.action_id`)
          .innerJoin("application", "application.id", "action.application_id")
          .leftJoin("sub_application", "sub_application.application_id", "action.application_id")
          .leftJoin("application_closed", "application_closed.application_id", "action.application_id")
          .leftJoin("role_entry", "role_entry.application_id", "action.application_id")
          .select((expression) => [
            "action.identifier",
            "application_closed.id as closed_id",
            "role_entry.role_id as entry_role_id",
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
          .where(
            sql<boolean>`lower(action.identifier) in (${sql.join(
              ways.filter((one) => one.way === way).map((one) => one.actionIdentifier.toLowerCase()),
            )})`,
          )
          .execute();
        return [way, new Map(rows.map((row) => [row.identifier.toLowerCase(), row]))] as const;
      }),
    ),
  );
  const found = ways.map(({ actionIdentifier, way }) => actions.get(way)!.get(actionIdentifier.toLowerCase()));
  // Every Action asked is of the one Application: its Roles are read once.
  const applicationId = found.find((action) => action !== undefined)?.application_id;
  const roles =
    applicationId === undefined
      ? []
      : await accountRoles(database, { accountId: access.accountId, applicationId, now });
  const roleIds = [...roles.map(({ id }) => id), NO_ID];
  // Closed (not open yet), the Application lets in only its entry Role's accounts: read with its Actions.
  const application = found.find((action) => action !== undefined);
  const shut =
    application !== undefined &&
    application.closed_id !== null &&
    !roles.some(({ id }) => id === application.entry_role_id);
  const links = new Map(
    await Promise.all(
      asked.map(async (way) => {
        const tables = wayTables(way);
        const actionWayIds = found.flatMap((action, index) =>
          action && ways[index]!.way === way ? [action.action_way_id] : [],
        );
        const rows =
          actionWayIds.length === 0
            ? []
            : await database
                .selectFrom(tables.roleAction)
                .select((expression) => [
                  `${tables.roleAction}.${tables.actionColumn} as action_way_id`,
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
                .where(tables.actionColumn, "in", actionWayIds)
                .where("role_id", "in", roleIds)
                .execute();
        return [way, rows] as const;
      }),
    ),
  );
  return ways.map(({ way }, index): AuthorizationAnswer => {
    const action = found[index];
    if (!action) return { allowed: false, reason: "action" };
    // An Application's own Access from client_credentials does no Action, whatever its account's Roles.
    if (access.noAction) return { allowed: false, reason: "authorization" };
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
    if (shut) return { allowed: false, reason: "closed" };
    const held = links.get(way)!.filter((link) => link.action_way_id === action.action_way_id);
    if (held.some(({ prohibited }) => prohibited)) return { allowed: false, reason: "prohibition" };
    if (held.length === 0) return { allowed: false, reason: "authorization" };
    if (action.requires_authentication && !isRecentlyAuthenticated(access, now))
      return { allowed: false, reason: "authentication" };
    return { allowed: true };
  });
}
