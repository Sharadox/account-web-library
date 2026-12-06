import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AccountDeletion } from "@sharadox/account-web-library/account-deletion/type";
import { removeAvatar } from "@sharadox/account-web-library/avatar-change";

/**
 * Deletes an account, keeping nothing but what a Punishment holds. Refused while it owns an Application (deleting one
 * removes everything in it, other people's files included, so its owner does that first). In order: the Avatar's
 * object, then its rows (the database refuses to delete an account that still has them); then, at once, the account
 * (its links, Authentication Methods, Accesses, memberships and Notifications go with it), its Identifier and its
 * Contacts, except an Identifier or Contact a Punishment is attached to, which stays so the Punishment can't be escaped.
 *
 * @example
 * const result = await deleteAccount(server, { accountId: access.accountId });
 */
export async function deleteAccount(
  server: AccountServer,
  { accountId }: { accountId: string },
): Promise<AccountDeletion> {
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
    .executeTakeFirst();
  if (owned) return { deleted: false, reason: "application-owner" };
  await removeAvatar(server, { accountId });
  await server.database.transaction().execute(async (transaction) => {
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
            selectFrom("punishment_identifier")
              .select("id")
              .whereRef("punishment_identifier.identifier_id", "=", "identifier.id"),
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
            selectFrom("punishment_contact").select("id").whereRef("punishment_contact.contact_id", "=", "contact.id"),
          ),
        ),
      )
      .execute();
  });
  return { deleted: true };
}
