import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import {
  AUTHENTICATOR_APPLICATION_ENCRYPTION,
  addAuthenticatorApplication,
} from "@sharadox/account-web-library/authenticator-application-add";
import { identifierKey } from "@sharadox/account-web-library/identifier";
import { decryptSecret } from "@sharadox/account-web-library/secret-encrypt";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";
import type { TestAuthenticatorSecret } from "@sharadox/account-web-library/test-authenticator-secret/type";
import type { TestAuthenticatorPrepare } from "@sharadox/account-web-library/test-authenticator-prepare/type";
import { inTransaction } from "@sharadox/database-web-library/transaction";

/**
 * Gives development test accounts an Authenticator Application with a known secret (`readTestAuthenticatorSecrets`),
 * so agents sign in as them with a code made in their own process (`testAuthenticatorCode`), without anyone's
 * mailbox. Not Required: the account's other methods still work. Run after the seed made the accounts: an account
 * that has one with that secret keeps it, an Identifier no account has is skipped, and running it again changes
 * nothing. Never on `index` (production); the site checks too that its database is the development one.
 *
 * @example
 * await prepareTestAuthenticators(server, readTestAuthenticatorSecrets(process.env.TEST_AUTHENTICATOR_SECRETS));
 */
export async function prepareTestAuthenticators(
  server: AccountServer,
  secrets: readonly TestAuthenticatorSecret[],
  now = Date.now(),
): Promise<TestAuthenticatorPrepare> {
  if (server.application.branch === "index") return { status: "refused", reason: "branch-protected" };
  const key = deriveSecret(server.secret, AUTHENTICATOR_APPLICATION_ENCRYPTION);
  const result = { status: "prepared" as const, added: [] as string[], kept: [] as string[], missing: [] as string[] };
  for (const { identifier, secret } of secrets) {
    const outcome = await inTransaction(server.database, async (transaction) => {
      const account = await transaction
        .selectFrom("identifier")
        .innerJoin("account_identifier", "account_identifier.identifier_id", "identifier.id")
        .select("account_identifier.account_id")
        .where((expression) => expression(expression.fn("lower", ["identifier.value"]), "=", identifierKey(identifier)))
        .executeTakeFirst();
      if (!account) return "missing";
      const rows = await transaction
        .selectFrom("authenticator_application")
        .innerJoin(
          "device_authentication_method",
          "device_authentication_method.id",
          "authenticator_application.device_authentication_method_id",
        )
        .innerJoin(
          "authentication_method",
          "authentication_method.id",
          "device_authentication_method.authentication_method_id",
        )
        .select("authenticator_application.secret_ciphertext")
        .where("authentication_method.account_id", "=", account.account_id)
        .execute();
      const same = (ciphertext: string) => Buffer.from(decryptSecret(ciphertext, key)).equals(Buffer.from(secret));
      if (rows.some(({ secret_ciphertext }) => same(secret_ciphertext))) return "kept";
      await addAuthenticatorApplication(transaction, {
        rootSecret: server.secret,
        accountId: account.account_id,
        secret,
        now,
      });
      return "added";
    });
    result[outcome].push(identifier);
  }
  return result;
}
