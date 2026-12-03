/** What a client may know about an account, by its scope (OpenID Connect's names). */
export interface AccountClaims {
  sub: string;
  /** With `profile`. */
  name?: string;
  /** With `profile`: the identifier, without the `@`. */
  preferred_username?: string;
  /** With `email`. */
  email?: string;
  email_verified?: true;
}
