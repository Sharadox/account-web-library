import { sql, type Kysely } from "kysely";
import { identifierConflict } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type {
  ApplicationCreate,
  ApplicationDelete,
  OwnedApplication,
} from "@sharadox/account-web-library/application/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { removeFiles } from "@sharadox/account-web-library/file-delete";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/** Thrown inside the transaction to undo it when the Index Role's identifier is taken. */
const TAKEN = new Error("defined-identifier-taken");

/**
 * The identifier of an Application's Index Role when an account creates it: the Application's own and `-index`
 * (`shop-index`), cut to the 100 characters an identifier may have, as a Role's identifier is unique across every
 * Application.
 *
 * @example
 * indexRoleIdentifier("shop"); // "shop-index"
 */
export const indexRoleIdentifier = (applicationIdentifier: string): string =>
  `${applicationIdentifier.slice(0, 94)}-index`;

/**
 * Creates an Application owned by an account, with its Index Role (`indexRoleIdentifier`, which every account
 * using the Application joins), the owner in it. Taken (`defined-identifier-taken`) when an Application, or a Role of
 * any, has the identifier its Index Role would have.
 *
 * @example
 * const result = await createApplication(database, { ownerAccountId: accountId, identifier: "shop" });
 */
export function createApplication(
  database: Kysely<AccountDatabase>,
  { ownerAccountId, identifier, now = Date.now() }: { ownerAccountId: string; identifier: string; now?: number },
): Promise<ApplicationCreate> {
  if (!isDefinedIdentifier(identifier))
    return Promise.resolve({ created: false, reason: "defined-identifier-invalid" });
  return inTransaction(database, async (transaction): Promise<ApplicationCreate> => {
    const application = await transaction
      .insertInto("application")
      .values({ identifier, owner_account_id: ownerAccountId, created_at: new Date(now) })
      .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!application) return { created: false, reason: "defined-identifier-taken" };
    const role = await transaction
      .insertInto("role")
      .values({ application_id: application.id, identifier: indexRoleIdentifier(identifier) })
      .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!role) throw TAKEN;
    await transaction.insertInto("role_index").values({ role_id: role.id, application_id: application.id }).execute();
    await transaction.insertInto("account_role").values({ account_id: ownerAccountId, role_id: role.id }).execute();
    return { created: true, applicationId: application.id };
  }).catch((error: unknown) => {
    // Its Index Role's identifier is another Application's Role's: nothing was written.
    if (error === TAKEN) return { created: false, reason: "defined-identifier-taken" } as const;
    throw error;
  });
}

/**
 * The Applications an account owns, by identifier.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const applications = await listOwnedApplications(database, { accountId });
 */
export async function listOwnedApplications(
  database: Kysely<AccountDatabase>,
  { accountId, ...page }: { accountId: string } & PageInput,
): Promise<Page<OwnedApplication>> {
  const { items, nextCursor } = await readPage(
    database
      .selectFrom("application")
      .select(["id", "identifier", "created_at"])
      .where("owner_account_id", "=", accountId),
    [
      { expression: sql.ref("identifier"), direction: "asc", type: "text" },
      { expression: sql.ref("id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  return {
    items: items.map(({ id, identifier, created_at }) => ({ id, identifier, createdAt: created_at })),
    nextCursor,
  };
}

/**
 * Deletes an Application, only for its owner: first its files through `removeFiles` (every object, confirmed gone,
 * then the Avatars and file rows pointing to them; an object still there stops it all, `file-storage`), then the
 * Application, which takes its Actions, Roles, Rules, Punishments, addresses, secret and Accesses with it.
 *
 * @example
 * await deleteApplication(server, { actorAccountId: accountId, applicationId });
 */
export async function deleteApplication(
  server: AccountServer,
  { actorAccountId, applicationId }: { actorAccountId: string; applicationId: string },
): Promise<ApplicationDelete> {
  const application = await ownedApplication(server.database, { accountId: actorAccountId, applicationId });
  if (!application) return { deleted: false, reason: "owner" };
  const files = await server.database
    .selectFrom("file")
    .select("id")
    .where("application_id", "=", application.id)
    .execute();
  const removal = await removeFiles(server, { fileIds: files.map(({ id }) => id) });
  if (!removal.removed) return { deleted: false, reason: removal.reason };
  await server.database.deleteFrom("application").where("id", "=", application.id).execute();
  return { deleted: true };
}
