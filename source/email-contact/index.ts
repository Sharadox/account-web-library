import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { normalizeEmail } from "@sharadox/account-web-library/email-address";
import type { EmailContact, FoundEmailContact } from "@sharadox/account-web-library/email-contact/type";

/**
 * The Contact of an Email and its account, if the Email is known; undefined otherwise (or for text that isn't an
 * address).
 *
 * @example
 * const found = await findEmailContact(database, "ana@example.com"); // { contactId, address, accountId }
 */
export async function findEmailContact(
  database: Kysely<AccountDatabase>,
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
    .select(["email.contact_id", "email.address", "account_contact.account_id"])
    .where("email.address", "=", normalized)
    .executeTakeFirst();
  return row && { contactId: row.contact_id, address: row.address, accountId: row.account_id };
}

/**
 * The Contact of an Email, made (without an account) when it doesn't exist yet: Authentication Codes are sent to
 * Contacts, and a Contact nobody claims is deleted by the daily cleanup. Throws for text that isn't an address.
 * Two requests at once end with one Contact (the loser's empty Contact is cleaned up daily too).
 *
 * @example
 * const { contactId } = await findOrCreateEmailContact(database, "Ana@Example.com");
 */
export async function findOrCreateEmailContact(
  database: Kysely<AccountDatabase>,
  address: string,
): Promise<EmailContact> {
  const normalized = normalizeEmail(address);
  const existing = await findEmailContact(database, normalized);
  if (existing) return { contactId: existing.contactId, address: normalized };
  const contact = await database.insertInto("contact").defaultValues().returning("id").executeTakeFirstOrThrow();
  const email = await database
    .insertInto("email")
    .values({ contact_id: contact.id, address: normalized })
    .onConflict((conflict) => conflict.column("address").doNothing())
    .returning("contact_id")
    .executeTakeFirst();
  if (email) return { contactId: email.contact_id, address: normalized };
  const winner = await findEmailContact(database, normalized);
  return { contactId: winner!.contactId, address: normalized };
}
