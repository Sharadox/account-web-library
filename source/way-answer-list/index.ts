import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { isRecentlyAuthenticated } from "@sharadox/account-web-library/access-authentication";
import { accountRoles } from "@sharadox/account-web-library/account-role";
import { listActions } from "@sharadox/account-web-library/action";
import { readEveryPage } from "@sharadox/account-web-library/page";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { WAYS, wayTables } from "@sharadox/account-web-library/way";
import type { Way } from "@sharadox/account-web-library/way/type";
import type { WayAnswer } from "@sharadox/account-web-library/way-answer-list/type";

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

/** For one way: the Actions some of the Roles link to it, and whether any of those links prohibits. */
async function linksOfWay(
  database: Kysely<AccountDatabase>,
  way: Way,
  roleIds: string[],
): Promise<Map<string, boolean>> {
  const tables = wayTables(way);
  const rows = await database
    .selectFrom(tables.roleAction)
    .innerJoin(tables.action, `${tables.action}.id`, `${tables.roleAction}.${tables.actionColumn}`)
    .select((expression) => [
      `${tables.action}.action_id`,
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
    .where(`${tables.roleAction}.role_id`, "in", [...roleIds, NO_ID])
    .execute();
  const links = new Map<string, boolean>();
  for (const { action_id, prohibited } of rows) links.set(action_id, (links.get(action_id) ?? false) || prohibited);
  return links;
}

/**
 * What `may` answers for every way of every Action of an Application, for one Access, in a few queries (the same
 * checks in the same order: the Access's Application, its specific Authorizations, the Application not open yet to
 * an account its entry Role doesn't hold (`closed`), a Prohibition of any of the
 * account's Roles beating any Permission, then a recent Authentication for ways that require one). For screens that
 * disable what the account may not do, and for programs asking the same (`listWayAnswers` behind an API operation).
 * The server still checks every operation with `may`. In the order of `listActions`, ways in `WAYS` order.
 *
 * @example
 * const answers = await listWayAnswers(database, { access, applicationIdentifier: "luis-pires-decor-web-application" });
 * // [{ actionIdentifier: "account", way: "read", allowed: false, reason: "prohibition" }, …]
 */
export async function listWayAnswers(
  database: Kysely<AccountDatabase>,
  { access, applicationIdentifier, now = Date.now() }: { access: Access; applicationIdentifier: string; now?: number },
): Promise<WayAnswer[]> {
  const application = await database
    .selectFrom("application")
    .leftJoin("application_closed", "application_closed.application_id", "application.id")
    .leftJoin("role_entry", "role_entry.application_id", "application.id")
    .select(["application.id", "application_closed.id as closed_id", "role_entry.role_id as entry_role_id"])
    .where(identifierIs("application.identifier", applicationIdentifier))
    .executeTakeFirst();
  if (!application) return [];
  const applicationId = application.id;
  const [actions, roles] = await Promise.all([
    readEveryPage((page) => listActions(database, { applicationId, ...page })),
    accountRoles(database, { accountId: access.accountId, applicationId, now }),
  ]);
  const roleIds = roles.map(({ id }) => id);
  const links = new Map(
    await Promise.all(WAYS.map(async (way) => [way, await linksOfWay(database, way, roleIds)] as const)),
  );
  const recent = isRecentlyAuthenticated(access, now);
  const shut = application.closed_id !== null && !roleIds.includes(application.entry_role_id!);
  return actions.flatMap(({ id, identifier, ways }) =>
    ways.map(({ way, requiresAuthentication }): WayAnswer => {
      const answer = { actionIdentifier: identifier, way };
      if (access.applicationId !== applicationId) return { ...answer, allowed: false, reason: "authorization" };
      if (
        access.authorizations.length > 0 &&
        !access.authorizations.some((authorization) => authorization.actionId === id && authorization.way === way)
      )
        return { ...answer, allowed: false, reason: "authorization" };
      if (shut) return { ...answer, allowed: false, reason: "closed" };
      const prohibited = links.get(way)!.get(id);
      if (prohibited) return { ...answer, allowed: false, reason: "prohibition" };
      if (prohibited === undefined) return { ...answer, allowed: false, reason: "authorization" };
      if (requiresAuthentication && !recent) return { ...answer, allowed: false, reason: "authentication" };
      return { ...answer, allowed: true };
    }),
  );
}
