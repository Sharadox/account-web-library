export interface IdentityTokenOptions {
  /** The account server's secret. */
  secret: string;
  /** The account site's address. */
  issuer: string;
  /** Who it is for: the client's `client_id`. */
  clientKey: string;
  accountId: string;
  sessionId: string | null;
  signedInAt: Date | null;
  nonce: string | null;
  scope: string[];
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}
