import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ContactLink } from "@sharadox/account-web-library/contact-link/type";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";

/**
 * Links a Contact to an account as a Contact Authentication Method (Required if asked), all at once. Only once the
 * Contact was proven (its Authentication Code): this function doesn't check. A Contact belongs to one account.
 *
 * @example
 * const result = await linkContact(database, { accountId, contactId });
 */
export function linkContact(
  database: Kysely<AccountDatabase>,
  { accountId, contactId, required = false }: { accountId: string; contactId: string; required?: boolean },
): Promise<ContactLink> {
  return inTransaction(database, async (transaction): Promise<ContactLink> => {
    const link = await transaction
      .insertInto("account_contact")
      .values({ account_id: accountId, contact_id: contactId })
      .onConflict((conflict) => conflict.column("contact_id").doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!link) {
      const owner = await transaction
        .selectFrom("account_contact")
        .select("account_id")
        .where("contact_id", "=", contactId)
        .executeTakeFirstOrThrow();
      return { linked: false, reason: owner.account_id === accountId ? "already" : "taken" };
    }
    const method = await transaction
      .insertInto("authentication_method")
      .values({ account_id: accountId })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (required)
      await transaction
        .insertInto("required_authentication_method")
        .values({ authentication_method_id: method.id })
        .execute();
    await transaction
      .insertInto("contact_authentication_method")
      .values({ authentication_method_id: method.id, account_contact_id: link.id })
      .execute();
    return { linked: true, authenticationMethodId: method.id };
  });
}
