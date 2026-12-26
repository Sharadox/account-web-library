/**
 * The WebAuthn relying party a site's passkeys belong to: the registrable domain, so one passkey works on every
 * application of the domain (`account.sharadox.com`, `calendar.sharadox.com`…) and later in the extension and the
 * mobile applications.
 */
export interface PasskeyRelyingParty {
  /** The registrable domain (`sharadox.com`, `luispiresdecor.com`; `localhost` in development). */
  identifier: string;
  /** The name an authenticator shows (`Sharadox`). */
  name: string;
  /** Every origin allowed to answer (`https://account.sharadox.com`, `https://development.account.sharadox.com`…). */
  origins: readonly string[];
}
