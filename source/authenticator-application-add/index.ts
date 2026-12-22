import type { Kysely } from "kysely";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { encryptSecret } from "@sharadox/account-web-library/secret-encrypt";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";

/** The purpose the key that encrypts Authenticator Application secrets is derived for. */
export const AUTHENTICATOR_APPLICATION_ENCRYPTION = "authenticator-application-encryption";

/**
 * Writes an account's Authenticator Application, in a transaction the caller holds: its Authentication Method
 * (Required if asked), its Device and its secret, encrypted with a key derived from the server's root secret (never
 * stored in the database). `lastUsedStep` is the step of the code that confirmed it (-1: none yet).
 *
 * @example
 * await addAuthenticatorApplication(transaction, { rootSecret: server.secret, accountId, secret, lastUsedStep: step });
 */
export async function addAuthenticatorApplication(
  database: Kysely<AccountServerDatabase>,
  {
    rootSecret,
    accountId,
    secret,
    lastUsedStep = -1,
    required = false,
    now = Date.now(),
  }: {
    rootSecret: string;
    accountId: string;
    secret: Uint8Array;
    lastUsedStep?: number;
    required?: boolean;
    now?: number;
  },
): Promise<{ authenticationMethodId: string }> {
  const method = await database
    .insertInto("authentication_method")
    .values({ account_id: accountId, created_at: new Date(now) })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (required)
    await database
      .insertInto("required_authentication_method")
      .values({ authentication_method_id: method.id })
      .execute();
  const device = await database
    .insertInto("device_authentication_method")
    .values({ authentication_method_id: method.id })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("authenticator_application")
    .values({
      device_authentication_method_id: device.id,
      secret_ciphertext: encryptSecret(secret, deriveSecret(rootSecret, AUTHENTICATOR_APPLICATION_ENCRYPTION)),
      last_used_step: lastUsedStep,
    })
    .execute();
  return { authenticationMethodId: method.id };
}
