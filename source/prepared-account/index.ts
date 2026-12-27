import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { PreparedAccount } from "@sharadox/account-web-library/account-prepare/type";
import { createAccount } from "@sharadox/account-web-library/account-create";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";

/**
 * The id of the account whose Contact is the Email, made when missing (with the Index Roles of `applicationIdentifier`
 * and its sub-Applications, as a sign-up there gives); throws, naming `what`, when it can't be made. For setting
 * Applications up (the owner, preview accounts), never for people signing up.
 *
 * @example
 * const accountId = await findOrCreatePreparedAccount(database, { keyring, account: owner, what: "the owner's account", applicationIdentifier });
 */
export async function findOrCreatePreparedAccount(
  database: Kysely<AccountDatabase>,
  {
    keyring,
    account: { name, identifier, email },
    what,
    applicationIdentifier,
  }: { keyring: FieldKeyring; account: PreparedAccount; what: string; applicationIdentifier?: string },
): Promise<string> {
  const { contactId } = await findOrCreateEmailContact(database, keyring, email);
  const existing = await database
    .selectFrom("account_contact")
    .select("account_id")
    .where("contact_id", "=", contactId)
    .executeTakeFirst();
  if (existing) return existing.account_id;
  const created = await createAccount(database, { keyring, name, identifier, contactId, applicationIdentifier });
  if (!created.created) throw new Error(`${what} can't be made: ${created.reason}`);
  return created.accountId;
}
