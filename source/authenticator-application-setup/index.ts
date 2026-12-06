import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type {
  AuthenticatorApplicationConfirmation,
  AuthenticatorApplicationSetup,
} from "@sharadox/account-web-library/authenticator-application-setup/type";
import { decodeBase32, encodeBase32 } from "@sharadox/account-web-library/base-32";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { openTicket, sealTicket } from "@sharadox/account-web-library/sealed-ticket";
import { encryptSecret } from "@sharadox/account-web-library/secret-encryption";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";
import { createTotpSecret, totpUri, verifyTotp } from "@sharadox/account-web-library/totp";

const PURPOSE = "authenticator-application";

/**
 * Starts adding an Authenticator Application: a new secret, to scan (`uri`) or type (`secret`), stored nowhere but in
 * the sealed `ticket` until a right code confirms it (15 minutes). Ask for an Authentication first.
 *
 * @example
 * const setup = await startAuthenticatorApplication(server, { accountId, issuer: "Luis Pires Decor" });
 */
export async function startAuthenticatorApplication(
  server: AccountServer,
  { accountId, issuer, now = Date.now() }: { accountId: string; issuer: string; now?: number },
): Promise<AuthenticatorApplicationSetup> {
  const identifier = await server.database
    .selectFrom("account_identifier")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select("identifier.value")
    .where("account_identifier.account_id", "=", accountId)
    .executeTakeFirstOrThrow();
  const secret = encodeBase32(createTotpSecret());
  return {
    ticket: sealTicket({ accountId, secret }, { secret: server.secret, purpose: PURPOSE, lifetimeSeconds: 900, now }),
    uri: totpUri({ issuer, account: identifier.value, secret: decodeBase32(secret) }),
    secret,
  };
}

/**
 * Adds the Authenticator Application once it shows a right code (Required if asked), its secret encrypted with a
 * key kept outside the database.
 *
 * @example
 * const result = await confirmAuthenticatorApplication(server, { accountId, ticket: setup.ticket, code });
 */
export async function confirmAuthenticatorApplication(
  server: AccountServer,
  {
    accountId,
    ticket,
    code,
    required = false,
    now = Date.now(),
  }: { accountId: string; ticket: string; code: string; required?: boolean; now?: number },
): Promise<AuthenticatorApplicationConfirmation> {
  const reading = openTicket<{ accountId: string; secret: string }>(ticket, {
    secret: server.secret,
    purpose: PURPOSE,
    now,
  });
  if (!reading.valid || reading.data.accountId !== accountId) return { added: false, reason: "ticket" };
  const secret = decodeBase32(reading.data.secret);
  const verification = verifyTotp(secret, code.replace(/\s/g, ""), now);
  if (!verification.valid) return { added: false, reason: "incorrect" };
  return inTransaction(server.database, async (transaction) => {
    const method = await transaction
      .insertInto("authentication_method")
      .values({ account_id: accountId, created_at: new Date(now) })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (required)
      await transaction
        .insertInto("required_authentication_method")
        .values({ authentication_method_id: method.id })
        .execute();
    const device = await transaction
      .insertInto("device_authentication_method")
      .values({ authentication_method_id: method.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("authenticator_application")
      .values({
        device_authentication_method_id: device.id,
        secret_ciphertext: encryptSecret(secret, deriveSecret(server.secret, "authenticator-application-encryption")),
        last_used_step: verification.step,
      })
      .execute();
    return { added: true, authenticationMethodId: method.id };
  });
}
