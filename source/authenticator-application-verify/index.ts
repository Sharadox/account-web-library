import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { decryptSecret } from "@sharadox/account-web-library/secret-encrypt";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";
import { verifyTotp } from "@sharadox/account-web-library/totp";
import { AUTHENTICATOR_APPLICATION_ENCRYPTION } from "@sharadox/account-web-library/authenticator-application-add";

/**
 * Checks a code from one of the account's Authenticator Applications (spaces ignored). A code works once: the step
 * it was for is recorded, so it can't be replayed. Limit the attempts first (`limitVerification`).
 *
 * @example
 * const { valid } = await verifyAuthenticatorApplication(server, { accountId, authenticationMethodId, code });
 */
export function verifyAuthenticatorApplication(
  server: AccountServer,
  {
    accountId,
    authenticationMethodId,
    code,
    now = Date.now(),
  }: { accountId: string; authenticationMethodId: string; code: string; now?: number },
): Promise<{ valid: boolean }> {
  return inTransaction(server.database, async (transaction) => {
    const row = await transaction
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
      .select([
        "authenticator_application.id",
        "authenticator_application.secret_ciphertext",
        "authenticator_application.last_used_step",
      ])
      .where("authentication_method.id", "=", authenticationMethodId)
      .where("authentication_method.account_id", "=", accountId)
      .forUpdate("authenticator_application")
      .executeTakeFirst();
    if (!row) return { valid: false };
    const secret = decryptSecret(
      row.secret_ciphertext,
      deriveSecret(server.secret, AUTHENTICATOR_APPLICATION_ENCRYPTION),
    );
    const verification = verifyTotp(secret, code.replace(/\s/g, ""), now, { lastUsedStep: row.last_used_step });
    if (!verification.valid) return { valid: false };
    await transaction
      .updateTable("authenticator_application")
      .set({ last_used_step: verification.step })
      .where("id", "=", row.id)
      .execute();
    return { valid: true };
  });
}
