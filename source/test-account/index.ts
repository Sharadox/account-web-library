import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { TEST_FIELD_KEYRING } from "@sharadox/account-web-library/test-database";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccount } from "@sharadox/account-web-library/account-create";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import type { TestAccount } from "@sharadox/account-web-library/test-account/type";

/**
 * For tests: an account named after its Identifier, with `<identifier>@example.com` as its Contact Authentication
 * Method, joining the Index Role of `applicationIdentifier` when given, its personal columns encrypted with `keyring`
 * (`TEST_FIELD_KEYRING` by default, the test database's).
 *
 * @example
 * const { accountId } = await createTestAccount(memory.database, "ana");
 */
export async function createTestAccount(
  database: Kysely<AccountDatabase>,
  identifier: string,
  {
    now,
    applicationIdentifier,
    keyring = TEST_FIELD_KEYRING,
  }: { now?: number; applicationIdentifier?: string; keyring?: FieldKeyring } = {},
): Promise<TestAccount> {
  const { contactId } = await findOrCreateEmailContact(database, keyring, `${identifier.toLowerCase()}@example.com`);
  const result = await createAccount(database, {
    keyring,
    name: identifier,
    identifier,
    contactId,
    ...(now === undefined ? {} : { now }),
    ...(applicationIdentifier === undefined ? {} : { applicationIdentifier }),
  });
  if (!result.created) throw new Error(`test account "${identifier}" not created: ${result.reason}`);
  return {
    accountId: result.accountId,
    identifierId: result.identifierId,
    contactId,
    authenticationMethodId: result.authenticationMethodId,
  };
}
