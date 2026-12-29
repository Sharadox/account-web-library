import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { accountRoles } from "@sharadox/account-web-library/account-role";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";

/**
 * Whether an Access's account is banned from an Application: it holds the Application's Ban Role
 * (`<rolePrefix>-ban`, which a Ban Punishment of the Application or of its parent gives), by hand or by an issued
 * Punishment in force. An Application that isn't there bans no one (its entry is closed to everyone anyway).
 *
 * @example
 * if (await readApplicationBan(database, { access, applicationIdentifier, rolePrefix: "platform" }))
 *   return <ApplicationBanned locale={locale} punishmentsHref={`${account}/${locale}/punishments`} />;
 */
export async function readApplicationBan(
  database: Kysely<AccountDatabase>,
  {
    access,
    applicationIdentifier,
    rolePrefix,
    now = Date.now(),
  }: { access: Access; applicationIdentifier: string; rolePrefix: string; now?: number },
): Promise<boolean> {
  const application = await database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", applicationIdentifier))
    .executeTakeFirst();
  if (!application) return false;
  const ban = `${rolePrefix}-ban`.toLowerCase();
  const roles = await accountRoles(database, { accountId: access.accountId, applicationId: application.id, now });
  return roles.some(({ identifier }) => identifier.toLowerCase() === ban);
}
