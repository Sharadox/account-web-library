import { sql } from "kysely";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type {
  ApplicationAccountDelete,
  ApplicationAccountView,
} from "@sharadox/account-web-library/application-account/type";
import { removeFiles } from "@sharadox/account-web-library/file-delete";
import { isUuid } from "@sharadox/account-web-library/uuid-check";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

const isHosting = (server: AccountServer, identifier: string) =>
  identifier.toLowerCase() === server.application.identifier.toLowerCase();

/**
 * An account's Application Accounts (the Applications it uses, by identifier), each marked when it is the hosting
 * Application's or the account owns the Application.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const applicationAccounts = await listApplicationAccounts(server, { accountId });
 */
export async function listApplicationAccounts(
  server: AccountServer,
  { accountId, ...page }: { accountId: string } & PageInput,
): Promise<Page<ApplicationAccountView>> {
  const query = server.database
    .selectFrom("application_account")
    .innerJoin("application", "application.id", "application_account.application_id")
    .select([
      "application.id",
      "application.identifier",
      "application.owner_account_id",
      "application_account.created_at",
    ])
    .where("application_account.account_id", "=", accountId);
  const { items, nextCursor } = await readPage(
    query,
    [
      { expression: sql.ref("application.identifier"), direction: "asc", type: "text" },
      { expression: sql.ref("application.id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  return {
    nextCursor,
    items: items.map((row) => ({
      applicationId: row.id,
      identifier: row.identifier,
      createdAt: row.created_at,
      hosting: isHosting(server, row.identifier),
      owned: row.owner_account_id === accountId,
    })),
  };
}

/**
 * Deletes an account's Application Account in one Application, with everything the account has there: its files
 * first (`removeFiles`: each object deleted and confirmed gone, else everything stays, `file-storage`), then its
 * memberships, Accesses (they end at once: introspection says inactive), codes of Sign In with…, bell and switches.
 * Its Punishments stay (they hold its Identifier and Contacts), and so does an Application it owns. The hosting
 * Application's goes only with Delete Account. Signing in to the Application again makes a new one.
 *
 * @example
 * await deleteApplicationAccount(server, { accountId, applicationId }); // { deleted: true }
 */
export async function deleteApplicationAccount(
  server: AccountServer,
  { accountId, applicationId }: { accountId: string; applicationId: string },
): Promise<ApplicationAccountDelete> {
  if (!isUuid(applicationId)) return { deleted: false, reason: "application-account" };
  const { database } = server;
  const found = await database
    .selectFrom("application_account")
    .innerJoin("application", "application.id", "application_account.application_id")
    .select(["application_account.id", "application.identifier"])
    .where("application_account.account_id", "=", accountId)
    .where("application_account.application_id", "=", applicationId)
    .executeTakeFirst();
  if (!found) return { deleted: false, reason: "application-account" };
  if (isHosting(server, found.identifier)) return { deleted: false, reason: "hosting-application" };
  const files = await database
    .selectFrom("account_avatar")
    .innerJoin("file", "file.id", "account_avatar.file_id")
    .select("file.id")
    .where("account_avatar.account_id", "=", accountId)
    .where("file.application_id", "=", applicationId)
    .execute();
  if (files.length > 0) {
    const removal = await removeFiles(server, { fileIds: files.map(({ id }) => id) });
    if (!removal.removed) return { deleted: false, reason: removal.reason };
  }
  await database.deleteFrom("application_account").where("id", "=", found.id).execute();
  return { deleted: true };
}
