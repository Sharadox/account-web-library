import { decryptSecret, encryptSecret } from "@sharadox/account-web-library/secret-encryption";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";
import type { SealedTicketOptions, SealedTicketReading } from "@sharadox/account-web-library/sealed-ticket/type";

const key = (secret: string, purpose: string) => deriveSecret(secret, `sealed-ticket:${purpose}`);

/**
 * A short-lived ticket carrying data between two steps without storing anything, sealed with AES-256-GCM: unlike a
 * signed ticket, it can't even be read (an Authentication in progress must not show whether an account exists).
 *
 * @example
 * const ticket = sealTicket(state, { secret: server.secret, purpose: "authentication", lifetimeSeconds: 900 });
 */
export function sealTicket(
  data: unknown,
  { secret, purpose, lifetimeSeconds, now = Date.now() }: SealedTicketOptions & { lifetimeSeconds: number },
): string {
  const body = JSON.stringify({ data, expiresAt: now + lifetimeSeconds * 1000 });
  return encryptSecret(new TextEncoder().encode(body), key(secret, purpose));
}

/**
 * The data of a ticket made by `sealTicket`, if it is intact, for this purpose, and not expired.
 *
 * @example
 * const reading = openTicket<AuthenticationState>(ticket, { secret: server.secret, purpose: "authentication" });
 */
export function openTicket<Data>(
  ticket: string,
  { secret, purpose, now = Date.now() }: SealedTicketOptions,
): SealedTicketReading<Data> {
  let content: { data: Data; expiresAt: number };
  try {
    content = JSON.parse(new TextDecoder().decode(decryptSecret(ticket, key(secret, purpose)))) as typeof content;
  } catch {
    return { valid: false, reason: "invalid" };
  }
  if (content.expiresAt <= now) return { valid: false, reason: "expired" };
  return { valid: true, data: content.data };
}
