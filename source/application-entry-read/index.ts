import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import type { ApplicationEntry } from "@sharadox/account-web-library/application-entry-read/type";
import { accountRoles } from "@sharadox/account-web-library/account-role";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";

/**
 * Whether the account holds the entry Role of a closed Application (one read for the Application, one for the Roles).
 * An Application that isn't there (not set up yet) is closed to everyone: a gate never opens by being missing.
 */
async function entryOf(
  database: Kysely<AccountDatabase>,
  { accountId, now }: { accountId: string; now: number },
  application: { id: string; closed_id: string | null; entry_role_id: string | null } | undefined,
): Promise<ApplicationEntry> {
  if (!application) return "closed";
  if (application.closed_id === null) return "open";
  const roles = await accountRoles(database, { accountId, applicationId: application.id, now });
  return roles.some(({ id }) => id === application.entry_role_id) ? "open" : "closed";
}

/**
 * Whether the account gets into an Application by id (`readApplicationEntry`'s answer, for code that has the
 * Application's id and the account's, not an Access: Create Access, for one).
 *
 * @example
 * if ((await readAccountApplicationEntry(database, { accountId, applicationId })) === "closed") return refused("closed");
 */
export async function readAccountApplicationEntry(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId, now = Date.now() }: { accountId: string; applicationId: string; now?: number },
): Promise<ApplicationEntry> {
  const application = await database
    .selectFrom("application")
    .leftJoin("application_closed", "application_closed.application_id", "application.id")
    .leftJoin("role_entry", "role_entry.application_id", "application.id")
    .select(["application.id", "application_closed.id as closed_id", "role_entry.role_id as entry_role_id"])
    .where("application.id", "=", applicationId)
    .executeTakeFirst();
  return entryOf(database, { accountId, now }, application);
}

/**
 * Whether the Access's account gets into an Application (by identifier, any case), for a page deciding between the
 * Application and its "Not Open Yet" page (`ApplicationClosed`): `open` when the Application isn't closed
 * (`application_closed`: not open yet), or the account holds its entry Role (`role_entry`: its owner, the test
 * accounts off production, those the owner lets in, by hand or by an issued Punishment in force); `closed` otherwise.
 * An Application that isn't there (not set up yet) is `closed` to everyone. `may` refuses every Action of a closed Application to the others
 * (`closed`) whatever this answers: it only decides what to show.
 *
 * @example
 * const entry = await readApplicationEntry(database, { access, applicationIdentifier: "sharadox-calendar-web-application" });
 * if (entry === "closed") return <ApplicationClosed locale="en" accountSettingsHref="https://account.sharadox.com/en" />;
 */
export async function readApplicationEntry(
  database: Kysely<AccountDatabase>,
  { access, applicationIdentifier, now = Date.now() }: { access: Access; applicationIdentifier: string; now?: number },
): Promise<ApplicationEntry> {
  const application = await database
    .selectFrom("application")
    .leftJoin("application_closed", "application_closed.application_id", "application.id")
    .leftJoin("role_entry", "role_entry.application_id", "application.id")
    .select(["application.id", "application_closed.id as closed_id", "role_entry.role_id as entry_role_id"])
    .where(identifierIs("application.identifier", applicationIdentifier))
    .executeTakeFirst();
  return entryOf(database, { accountId: access.accountId, now }, application);
}
