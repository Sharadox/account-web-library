import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { normalizeEmail } from "@sharadox/account-web-library/email-address";
import {
  decryptEmailAddress,
  emailAddressIndex,
  encryptEmailAddress,
} from "@sharadox/account-web-library/email-address-field";
import type { EmailContact, FoundEmailContact } from "@sharadox/account-web-library/email-contact/type";

/**
 * The Contact of an Email and its account, if the Email is known (looked up by its blind index, with the server's
 * field keyring); undefined otherwise (or for text that isn't an address).
 *
 * @example
 * const found = await findEmailContact(database, keyring, "ana@example.com"); // { contactId, address, accountId }
 */
export async function findEmailContact(
  database: Kysely<AccountDatabase>,
  keyring: FieldKeyring,
  address: string,
): Promise<FoundEmailContact | undefined> {
  let normalized: string;
  try {
    normalized = normalizeEmail(address);
  } catch {
    return undefined;
  }
  const row = await database
    .selectFrom("email")
    .leftJoin("account_contact", "account_contact.contact_id", "email.contact_id")
    .select(["email.contact_id", "email.address_ciphertext", "account_contact.account_id"])
    .where("email.address_index", "=", await emailAddressIndex(keyring, normalized))
    .executeTakeFirst();
  return (
    row && {
      contactId: row.contact_id,
      address: await decryptEmailAddress(keyring, row.address_ciphertext),
      accountId: row.account_id,
    }
  );
}

/**
 * The Contact of an Email, made (without an account) when it doesn't exist yet: Authentication Codes are sent to
 * Contacts, and a Contact nobody claims is deleted by the daily cleanup. Throws for text that isn't an address.
 * Two requests at once end with one Contact (the loser's empty Contact is cleaned up daily too).
 *
 * @example
 * const { contactId } = await findOrCreateEmailContact(database, keyring, "Ana@Example.com");
 */
export async function findOrCreateEmailContact(
  database: Kysely<AccountDatabase>,
  keyring: FieldKeyring,
  address: string,
): Promise<EmailContact> {
  const normalized = normalizeEmail(address);
  const existing = await findEmailContact(database, keyring, normalized);
  if (existing) return { contactId: existing.contactId, address: normalized };
  return inTransaction(database, async (transaction) => {
    const contact = await transaction.insertInto("contact").defaultValues().returning("id").executeTakeFirstOrThrow();
    await transaction
      .insertInto("email")
      .values({ contact_id: contact.id, ...(await encryptEmailAddress(keyring, normalized)) })
      .onConflict((conflict) => conflict.column("address_index").doNothing())
      .execute();
    // Another made the Email first: the Contact made for nothing goes before the commit checks its type.
    await transaction
      .deleteFrom("contact")
      .where("id", "=", contact.id)
      .where((expression) =>
        expression.not(
          expression.exists(expression.selectFrom("email").select("id").where("contact_id", "=", contact.id)),
        ),
      )
      .execute();
    const winner = await findEmailContact(transaction, keyring, normalized);
    return { contactId: winner!.contactId, address: normalized };
  });
}
