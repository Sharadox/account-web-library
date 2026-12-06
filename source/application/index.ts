import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type {
  ApplicationCreation,
  ApplicationDeletion,
  OwnedApplication,
} from "@sharadox/account-web-library/application/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { fileKey } from "@sharadox/account-web-library/file-key";
import { isKey } from "@sharadox/account-web-library/key-check";

/**
 * Creates an Application owned by an account, with its Index Authorization Group (key `index`, which every account
 * using the Application joins), the owner in it.
 *
 * @example
 * const result = await createApplication(database, { ownerAccountId: accountId, key: "shop" });
 */
export function createApplication(
  database: Kysely<AccountDatabase>,
  { ownerAccountId, key, now = Date.now() }: { ownerAccountId: string; key: string; now?: number },
): Promise<ApplicationCreation> {
  if (!isKey(key)) return Promise.resolve({ created: false, reason: "key-invalid" });
  return inTransaction(database, async (transaction): Promise<ApplicationCreation> => {
    const application = await transaction
      .insertInto("application")
      .values({ key, owner_account_id: ownerAccountId, created_at: new Date(now) })
      .onConflict((conflict) => conflict.column("key").doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!application) return { created: false, reason: "key-taken" };
    const group = await transaction
      .insertInto("authorization_group")
      .values({ application_id: application.id, key: "index" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("account_authorization_group")
      .values({ account_id: ownerAccountId, authorization_group_id: group.id })
      .execute();
    return { created: true, applicationId: application.id };
  });
}

/**
 * The Applications an account owns, by key.
 *
 * @example
 * const applications = await listOwnedApplications(database, { accountId });
 */
export async function listOwnedApplications(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<OwnedApplication[]> {
  const rows = await database
    .selectFrom("application")
    .select(["id", "key", "created_at"])
    .where("owner_account_id", "=", accountId)
    .orderBy("key")
    .execute();
  return rows.map(({ id, key, created_at }) => ({ id, key, createdAt: created_at }));
}

/**
 * Deletes an Application, only for its owner: first every stored object of its files (no object is ever left
 * behind), then the Avatars and files that point to them, then the Application, which takes its Actions,
 * Authorization Groups, Rules, Penalties, addresses, secret and Accesses with it.
 *
 * @example
 * await deleteApplication(server, { actorAccountId: accountId, applicationId });
 */
export async function deleteApplication(
  server: AccountServer,
  { actorAccountId, applicationId }: { actorAccountId: string; applicationId: string },
): Promise<ApplicationDeletion> {
  const application = await ownedApplication(server.database, { accountId: actorAccountId, applicationId });
  if (!application) return { deleted: false, reason: "owner" };
  const files = await server.database
    .selectFrom("file")
    .select(["id", "area", "extension"])
    .where("application_id", "=", application.id)
    .execute();
  for (const file of files)
    await server.fileStorage.remove(
      fileKey({
        environment: server.application.environment,
        area: file.area,
        fileId: file.id,
        extension: file.extension,
      }),
    );
  await server.database.transaction().execute(async (transaction) => {
    const ids = files.map(({ id }) => id);
    if (ids.length > 0) {
      await transaction.deleteFrom("account_avatar").where("file_id", "in", ids).execute();
      await transaction.deleteFrom("file").where("id", "in", ids).execute();
    }
    await transaction.deleteFrom("application").where("id", "=", application.id).execute();
  });
  return { deleted: true };
}
