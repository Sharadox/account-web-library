import { decryptAccountName } from "@sharadox/account-web-library/account-name-field";
import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { createHmac } from "node:crypto";
import { generateRegistrationOptions, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/server";
import { passkeyAlgorithms } from "@sharadox/account-web-library/passkey-algorithm";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { createPasskeyChallenge } from "@sharadox/account-web-library/passkey-challenge";
import type { PasskeyRelyingParty } from "@sharadox/account-web-library/passkey-relying-party/type";
import { readPasskeyTransports } from "@sharadox/account-web-library/passkey-transport";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";

/**
 * The WebAuthn user handle of an account's passkeys: an HMAC of its id under a key derived from the server's root
 * secret (base64url, 32 bytes), the same for every passkey of the account (an authenticator keeps one passkey per
 * account) and telling nothing about it.
 *
 * @example
 * const handle = passkeyUserHandle(server.secret, accountId);
 */
export function passkeyUserHandle(rootSecret: string, accountId: string): string {
  return createHmac("sha256", deriveSecret(rootSecret, "passkey-user-handle")).update(accountId).digest("base64url");
}

/**
 * The options of a passkey registration for a signed-in account (give them to `navigator.credentials.create`, or to
 * the `passkey-browser` helper): a discoverable credential (`residentKey: "required"`), the person verified
 * (`userVerification: "required"`), attestation `none`, the PRF extension asked for, the account's own passkeys
 * excluded, the library's own algorithms (`passkeyAlgorithms`: post-quantum ML-DSA first), under the relying party
 * (the registrable domain). Its challenge is kept, by its hash, for 5 minutes, for
 * this account only. Ask for an Authentication first, as for any new Authentication Method.
 *
 * @example
 * const options = await startPasskeyRegistration(server, { accountId, relyingParty: { identifier: "sharadox.com", name: "Sharadox", origins } });
 */
export async function startPasskeyRegistration(
  server: AccountServer,
  { accountId, relyingParty, now = Date.now() }: { accountId: string; relyingParty: PasskeyRelyingParty; now?: number },
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const { database } = server;
  const account = await database
    .selectFrom("account")
    .innerJoin("account_identifier", "account_identifier.account_id", "account.id")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select(["account.name_ciphertext", "identifier.value_ciphertext"])
    .where("account.id", "=", accountId)
    .executeTakeFirst();
  if (!account) throw new Error("no account to register a passkey for");
  const passkeys = await database
    .selectFrom("passkey")
    .innerJoin(
      "device_authentication_method",
      "device_authentication_method.id",
      "passkey.device_authentication_method_id",
    )
    .innerJoin(
      "authentication_method",
      "authentication_method.id",
      "device_authentication_method.authentication_method_id",
    )
    .select(["passkey.id", "passkey.credential_identifier"])
    .where("authentication_method.account_id", "=", accountId)
    .orderBy("passkey.id")
    .execute();
  const transports = await readPasskeyTransports(
    database,
    passkeys.map(({ id }) => id),
  );
  const { challenge } = await createPasskeyChallenge(database, { accountId, now });
  return generateRegistrationOptions({
    rpName: relyingParty.name,
    rpID: relyingParty.identifier,
    userName: await decryptIdentifierValue(server.keyring, account.value_ciphertext),
    userDisplayName: await decryptAccountName(server.keyring, account.name_ciphertext),
    userID: new Uint8Array(Buffer.from(passkeyUserHandle(server.secret, accountId), "base64url")),
    challenge: new Uint8Array(Buffer.from(challenge, "base64url")),
    attestationType: "none",
    excludeCredentials: passkeys.map(({ id, credential_identifier }) => ({
      id: credential_identifier,
      transports: transports.get(id)!,
    })),
    authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
    extensions: { prf: {} },
    supportedAlgorithmIDs: passkeyAlgorithms(),
  });
}
