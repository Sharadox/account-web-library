export interface SealedTicketOptions {
  /** The account server's root secret (at least 32 characters). */
  secret: string;
  /** What the ticket is for: a ticket for one purpose is refused for any other. */
  purpose: string;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

export type SealedTicketReading<Data> = { valid: true; data: Data } | { valid: false; reason: "invalid" | "expired" };
