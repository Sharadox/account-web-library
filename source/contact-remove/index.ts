import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ContactRemove } from "@sharadox/account-web-library/contact-remove/type";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";

/**
 * Removes a Contact from an account, with its Contact Authentication Method; refused when it would leave the account
 * without one. The Contact itself is deleted, unless a Punishment holds it (it stays, without an account).
 *
 * @example
 * const result = await removeContact(database, { accountId, contactId });
 */
export function removeContact(
  database: Kysely<AccountDatabase>,
  { accountId, contactId }: { accountId: string; contactId: string },
): Promise<ContactRemove> {
  return inTransaction(database, async (transaction): Promise<ContactRemove> => {
    await transaction.selectFrom("account").select("id").where("id", "=", accountId).forUpdate().execute();
    const links = await transaction
      .selectFrom("account_contact")
      .select(["id", "contact_id"])
      .where("account_id", "=", accountId)
      .execute();
    const link = links.find((row) => row.contact_id === contactId);
    if (!link) return { removed: false, reason: "none" };
    if (links.length === 1) return { removed: false, reason: "last" };
    await transaction.deleteFrom("account_contact").where("id", "=", link.id).execute();
    await transaction
      .deleteFrom("contact")
      .where("id", "=", contactId)
      .where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom("issued_punishment_contact").select("id").where("contact_id", "=", contactId))),
      )
      .execute();
    return { removed: true };
  });
}
