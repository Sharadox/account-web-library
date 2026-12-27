import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type {
  AuthenticatorApplicationConfirm,
  AuthenticatorApplicationSetUp,
} from "@sharadox/account-web-library/authenticator-application-set-up/type";
import { decodeBase32, encodeBase32 } from "@sharadox/account-web-library/base-32";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { openTicket, sealTicket } from "@sharadox/account-web-library/sealed-ticket";
import { addAuthenticatorApplication } from "@sharadox/account-web-library/authenticator-application-add";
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
): Promise<AuthenticatorApplicationSetUp> {
  const identifier = await server.database
    .selectFrom("account_identifier")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select("identifier.value_ciphertext")
    .where("account_identifier.account_id", "=", accountId)
    .executeTakeFirstOrThrow();
  const secret = encodeBase32(createTotpSecret());
  return {
    ticket: sealTicket({ accountId, secret }, { secret: server.secret, purpose: PURPOSE, lifetimeSeconds: 900, now }),
    uri: totpUri({
      issuer,
      account: await decryptIdentifierValue(server.keyring, identifier.value_ciphertext),
      secret: decodeBase32(secret),
    }),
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
): Promise<AuthenticatorApplicationConfirm> {
  const reading = openTicket<{ accountId: string; secret: string }>(ticket, {
    secret: server.secret,
    purpose: PURPOSE,
    now,
  });
  if (!reading.valid || reading.data.accountId !== accountId) return { added: false, reason: "ticket" };
  const secret = decodeBase32(reading.data.secret);
  const verification = verifyTotp(secret, code.replace(/\s/g, ""), now);
  if (!verification.valid) return { added: false, reason: "incorrect" };
  const { authenticationMethodId } = await inTransaction(server.database, (transaction) =>
    addAuthenticatorApplication(transaction, {
      rootSecret: server.secret,
      accountId,
      secret,
      lastUsedStep: verification.step,
      required,
      now,
    }),
  );
  return { added: true, authenticationMethodId };
}
