import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccount } from "@sharadox/account-web-library/account-creation";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import type { TestAccount } from "@sharadox/account-web-library/test-account/type";

/**
 * For tests: an account named after its Identifier, with `<identifier>@example.com` as its Contact Authentication
 * Method, joining the Index Authorization Group of `applicationIdentifier` when given.
 *
 * @example
 * const { accountId } = await createTestAccount(memory.database, "ana");
 */
export async function createTestAccount(
  database: Kysely<AccountDatabase>,
  identifier: string,
  { now, applicationIdentifier }: { now?: number; applicationIdentifier?: string } = {},
): Promise<TestAccount> {
  const { contactId } = await findOrCreateEmailContact(database, `${identifier.toLowerCase()}@example.com`);
  const result = await createAccount(database, {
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
