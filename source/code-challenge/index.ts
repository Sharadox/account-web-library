import { createHash, timingSafeEqual } from "node:crypto";

const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

/**
 * The PKCE challenge (S256, RFC 7636) of a verifier: the client sends it when asking for a code, and the verifier
 * itself when exchanging it, so a stolen code is worthless.
 *
 * @example
 * codeChallenge(verifier); // sent as code_challenge
 */
export function codeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

/**
 * Whether a verifier (43 to 128 allowed characters) is the one behind a challenge, compared in constant time.
 *
 * @example
 * if (!verifiesChallenge(body.code_verifier, code.code_challenge)) return refused("invalid_grant");
 */
export function verifiesChallenge(verifier: string, challenge: string): boolean {
  if (!VERIFIER.test(verifier)) return false;
  const expected = Buffer.from(codeChallenge(verifier));
  const given = Buffer.from(challenge);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
