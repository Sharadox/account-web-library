import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { decryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * An account's Emails, every one proven by an Authentication Code before it became the account's (a Contact that
 * was never proven belongs to no account), lowercase as they are stored, opened with the server's field keyring, in
 * alphabetical order (sorted once opened); none for an account that doesn't exist. For linking what another system
 * knows by Email to the account (a platform's clients).
 *
 * @example
 * const emails = await readVerifiedEmails(database, keyring, access.accountId); // ["ana@example.com"]
 */
export async function readVerifiedEmails(
  database: Kysely<AccountDatabase>,
  keyring: FieldKeyring,
  accountId: string,
): Promise<string[]> {
  if (!isUuid(accountId)) return [];
  const rows = await database
    .selectFrom("account_contact")
    .innerJoin("email", "email.contact_id", "account_contact.contact_id")
    .select("email.address_ciphertext")
    .where("account_contact.account_id", "=", accountId)
    .execute();
  const addresses = await Promise.all(
    rows.map(({ address_ciphertext }) => decryptEmailAddress(keyring, address_ciphertext)),
  );
  return addresses.sort();
}
