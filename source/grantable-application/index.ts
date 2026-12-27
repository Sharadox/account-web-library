import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ActionReference } from "@sharadox/account-web-library/access-create-panel/type";
import { listActions } from "@sharadox/account-web-library/action";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { readEveryPage } from "@sharadox/account-web-library/page";
import { readAccountApplicationEntry } from "@sharadox/account-web-library/application-entry-read";
import type { GrantableApplication } from "@sharadox/account-web-library/grantable-application/type";

/** The Application and its sub-Applications (none has its own: one level only), the Application first, then by identifier. */
async function grantableApplications(
  database: Kysely<AccountDatabase>,
  applicationId: string,
): Promise<{ id: string; identifier: string }[]> {
  const own = await database
    .selectFrom("application")
    .select(["id", "identifier"])
    .where("id", "=", applicationId)
    .executeTakeFirst();
  if (!own) return [];
  const subApplications = await database
    .selectFrom("sub_application")
    .innerJoin("application", "application.id", "sub_application.application_id")
    .select(["application.id", "application.identifier"])
    .where("sub_application.parent_application_id", "=", applicationId)
    .orderBy((expression) => expression.fn("lower", ["application.identifier"]))
    .execute();
  return [own, ...subApplications];
}

/**
 * The ways of Actions an Access made on an Application's site may be limited to: every way of the Application's own
 * Actions, then of each of its sub-Applications' (a product signing in with the site's accounts), by Application
 * identifier, each Application's Actions by identifier. A person's sign-in on the site works in its sub-Applications,
 * but an artificial-intelligence or Application Access works only in the one it was made for (`may`), so a key for a
 * product is made for the product. Every page of Actions is read (an Application has few).
 *
 * @example
 * const actions = await listGrantableActions(database, { applicationId: await serverApplicationId(server) });
 * // [{ applicationIdentifier: "sharadox-web-application", actionIdentifier: "account", way: "read" }, …,
 * //  { applicationIdentifier: "sharadox-calendar-web-application", actionIdentifier: "calendar", way: "read" }, …]
 */
export async function listGrantableActions(
  database: Kysely<AccountDatabase>,
  { applicationId }: { applicationId: string },
): Promise<ActionReference[]> {
  const applications = await grantableApplications(database, applicationId);
  const listed = await Promise.all(
    applications.map(async (application) => {
      const actions = await readEveryPage((page) => listActions(database, { applicationId: application.id, ...page }));
      return actions.flatMap(({ identifier, ways }) =>
        ways.map(({ way }) => ({ applicationIdentifier: application.identifier, actionIdentifier: identifier, way })),
      );
    }),
  );
  return listed.flat();
}

/**
 * The id of the Application an Access may be made for on an Application's site, by identifier (any case): the
 * Application itself or one of its sub-Applications; undefined for any other (another owner's, another parent's, the
 * parent of a sub-Application, none at all), so Create Access never makes a key for an Application it doesn't list.
 *
 * @example
 * const id = await findGrantableApplicationId(database, {
 *   applicationId: await serverApplicationId(server),
 *   applicationIdentifier: "sharadox-calendar-web-application",
 * });
 * if (!id) return refused("application");
 */
export async function findGrantableApplicationId(
  database: Kysely<AccountDatabase>,
  { applicationId, applicationIdentifier }: { applicationId: string; applicationIdentifier: string },
): Promise<string | undefined> {
  const row = await database
    .selectFrom("application")
    .leftJoin("sub_application", "sub_application.application_id", "application.id")
    .select("application.id")
    .where(identifierIs("application.identifier", applicationIdentifier))
    .where((expression) =>
      expression.or([
        expression("application.id", "=", applicationId),
        expression("sub_application.parent_application_id", "=", applicationId),
      ]),
    )
    .executeTakeFirst();
  return row?.id;
}

/**
 * What Create Access answers for an account asking for an Access of an Application on an Application's site
 * (`findGrantableApplicationId`'s Application), refused with `closed` when that Application isn't open yet and the
 * account isn't among those its entry Role lets in: no key (artificial-intelligence or Application) ever exists for an
 * account a closed Application refuses. The route answers 403 for either refusal (`ROUTE_STATUS`).
 *
 * @example
 * const grantable = await findGrantableApplication(database, {
 *   applicationId: await serverApplicationId(server),
 *   applicationIdentifier: "sharadox-calendar-web-application",
 *   accountId,
 * });
 * if (!grantable.found) return refused(grantable.reason);
 */
export async function findGrantableApplication(
  database: Kysely<AccountDatabase>,
  {
    applicationId,
    applicationIdentifier,
    accountId,
    now = Date.now(),
  }: { applicationId: string; applicationIdentifier: string; accountId: string; now?: number },
): Promise<GrantableApplication> {
  const found = await findGrantableApplicationId(database, { applicationId, applicationIdentifier });
  if (found === undefined) return { found: false, reason: "application" };
  if ((await readAccountApplicationEntry(database, { accountId, applicationId: found, now })) === "closed")
    return { found: false, reason: "closed" };
  return { found: true, applicationId: found };
}
