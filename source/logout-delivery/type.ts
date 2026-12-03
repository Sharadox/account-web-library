export interface LogoutDeliveryOptions {
  /** The account server's secret. */
  secret: string;
  /** The account site's address. */
  issuer: string;
  /** What sends the messages (`fetch` by default). */
  send?: typeof fetch;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}
