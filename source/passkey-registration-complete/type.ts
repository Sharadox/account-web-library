/**
 * What completing a passkey registration gives: the new Authentication Method and passkey, and whether its
 * authenticator gives PRF (only then can it open the account's encrypted data); or why not: `challenge` (unknown,
 * spent, expired or another account's), `invalid` (a malformed answer, another origin or relying party, the person
 * not verified, a PRF output sent), `known` (the credential is registered already).
 */
export type PasskeyRegistration =
  | { added: true; authenticationMethodId: string; passkeyId: string; prf: boolean }
  | { added: false; reason: "challenge" | "invalid" | "known" };
