import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ApplicationReference } from "@sharadox/account-web-library/application-ownership/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * The Application with this id if the account owns it (only the owner administers an Application); undefined
 * otherwise.
 *
 * @example
 * const application = await ownedApplication(database, { accountId, applicationId });
 * if (!application) return { defined: false, reason: "owner" };
 */
export async function ownedApplication(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId }: { accountId: string; applicationId: string },
): Promise<ApplicationReference | undefined> {
  if (!isUuid(applicationId)) return undefined;
  return database
    .selectFrom("application")
    .select(["id", "identifier"])
    .where("id", "=", applicationId)
    .where("owner_account_id", "=", accountId)
    .executeTakeFirst();
}
