import { decodeBase32 } from "@sharadox/account-web-library/base-32";
import { checkIdentifier, identifierKey } from "@sharadox/account-web-library/identifier";
import { totpCode } from "@sharadox/account-web-library/totp";
import type { TestAuthenticatorSecret } from "@sharadox/account-web-library/test-authenticator-secret/type";

/** The shortest secret taken: 80 bits (RFC 4226's minimum is 128; authenticator apps take 80). */
const MINIMUM_SECRET_BYTES = 10;

/** Refuses with a message that never repeats a secret. */
const refuse = (reason: string): never => {
  throw new Error(`test authenticator secrets: ${reason}`);
};

/**
 * Reads the development test accounts' Authenticator Application secrets from one line,
 * `<identifier>:<base 32 secret>` entries separated by commas (the form an environment variable holds them in).
 * Nothing set is no secret; anything malformed throws, with a message that never repeats a secret.
 *
 * @example
 * const secrets = readTestAuthenticatorSecrets(process.env.TEST_AUTHENTICATOR_SECRETS);
 */
export function readTestAuthenticatorSecrets(text: string | undefined): TestAuthenticatorSecret[] {
  const entries = (text ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  const seen = new Set<string>();
  return entries.map((entry, index) => {
    const separator = entry.indexOf(":");
    const identifier = separator === -1 ? "" : entry.slice(0, separator);
    const encoded = separator === -1 ? "" : entry.slice(separator + 1);
    if (!checkIdentifier(identifier).valid) refuse(`entry ${index + 1} has no valid Identifier`);
    if (seen.has(identifierKey(identifier))) refuse(`"${identifier}" is given twice`);
    seen.add(identifierKey(identifier));
    let secret: Uint8Array = new Uint8Array();
    try {
      secret = decodeBase32(encoded);
    } catch {
      refuse(`the secret of "${identifier}" is not base 32`);
    }
    if (secret.length < MINIMUM_SECRET_BYTES) refuse(`the secret of "${identifier}" is shorter than 80 bits`);
    return { identifier, secret };
  });
}

/**
 * A development test account's current Authenticator Application code, made inside the process from the line of
 * secrets (`readTestAuthenticatorSecrets`), for a browser test signing in as that account. Type it, never print it.
 * A code works once: wait for the next 30-second step before signing the same account in again.
 *
 * @example
 * await page.getByLabel("Digit 1").pressSequentially(
 *   testAuthenticatorCode(process.env.LUIS_PIRES_DECOR_DEVELOPMENT_TEST_AUTHENTICATOR_SECRETS, "luis-pires"),
 * );
 */
export function testAuthenticatorCode(text: string | undefined, identifier: string, now = Date.now()): string {
  const found = readTestAuthenticatorSecrets(text).find(
    (entry) => identifierKey(entry.identifier) === identifierKey(identifier),
  );
  if (!found) return refuse(`no secret for "${identifier}"`);
  return totpCode(found.secret, now);
}
