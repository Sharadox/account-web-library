import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import type { AccountDelete } from "@sharadox/account-web-library/account-delete/type";
import { deleteApplication } from "@sharadox/account-web-library/application";
import { removeAvatar } from "@sharadox/account-web-library/avatar-set";

/**
 * Deletes an account, keeping nothing but what a Punishment holds. In order: every Application it owns, with
 * everything in it (`deleteApplication`: its files' objects first, confirmed gone, then its rows, other accounts'
 * Avatars in it included); its own Avatar (`removeAvatar`, the same way); an object that can't be deleted stops
 * everything (`file-storage`) and the account stays, to try again. Then, at once, the account
 * (its links, Authentication Methods, Accesses, memberships and Communications go with it), its Identifier and its
 * Contacts, except an Identifier or Contact a Punishment is attached to, which stays so the Punishment can't be escaped.
 *
 * @example
 * const result = await deleteAccount(server, { accountId: access.accountId });
 */
export async function deleteAccount(
  server: AccountServer,
  { accountId }: { accountId: string },
): Promise<AccountDelete> {
  const account = await server.database
    .selectFrom("account")
    .select("id")
    .where("id", "=", accountId)
    .executeTakeFirst();
  if (!account) return { deleted: false, reason: "account" };
  const owned = await server.database
    .selectFrom("application")
    .select("id")
    .where("owner_account_id", "=", accountId)
    .execute();
  for (const { id } of owned) {
    const deletion = await deleteApplication(server, { actorAccountId: accountId, applicationId: id });
    if (!deletion.deleted) return { deleted: false, reason: "file-storage" };
  }
  const avatar = await removeAvatar(server, { accountId });
  if (!avatar.removed && avatar.reason) return { deleted: false, reason: avatar.reason };
  await inTransaction(server.database, async (transaction) => {
    const identifiers = await transaction
      .selectFrom("account_identifier")
      .select("identifier_id")
      .where("account_id", "=", accountId)
      .execute();
    const contacts = await transaction
      .selectFrom("account_contact")
      .select("contact_id")
      .where("account_id", "=", accountId)
      .execute();
    await transaction.deleteFrom("account").where("id", "=", accountId).execute();
    await transaction
      .deleteFrom("identifier")
      .where(
        "id",
        "in",
        identifiers.map(({ identifier_id }) => identifier_id),
      )
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom("issued_punishment_identifier")
              .select("id")
              .whereRef("issued_punishment_identifier.identifier_id", "=", "identifier.id"),
          ),
        ),
      )
      .execute();
    await transaction
      .deleteFrom("contact")
      .where(
        "id",
        "in",
        contacts.map(({ contact_id }) => contact_id),
      )
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom("issued_punishment_contact")
              .select("id")
              .whereRef("issued_punishment_contact.contact_id", "=", "contact.id"),
          ),
        ),
      )
      .execute();
  });
  return { deleted: true };
}
