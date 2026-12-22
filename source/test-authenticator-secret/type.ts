/** A development test account's Authenticator Application secret, by the account's Identifier. */
export interface TestAuthenticatorSecret {
  identifier: string;
  secret: Uint8Array;
}
