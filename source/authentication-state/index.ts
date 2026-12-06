import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AuthenticationState } from "@sharadox/account-web-library/authentication-state/type";
import { openTicket, sealTicket } from "@sharadox/account-web-library/sealed-ticket";

/** How long an Authentication may take, in seconds (each step gives a new ticket). */
export const AUTHENTICATION_LIFETIME_SECONDS = 1800;

/**
 * Seals the state of an Authentication into the ticket the page carries to the next step (30 minutes).
 *
 * @example
 * const ticket = sealAuthentication(server, state);
 */
export function sealAuthentication(
  server: Pick<AccountServer, "secret">,
  state: AuthenticationState,
  now = Date.now(),
): string {
  return sealTicket(state, {
    secret: server.secret,
    purpose: "authentication",
    lifetimeSeconds: AUTHENTICATION_LIFETIME_SECONDS,
    now,
  });
}

/**
 * The state in a ticket made by `sealAuthentication`, or undefined when it isn't intact or has expired.
 *
 * @example
 * const state = openAuthentication(server, ticket);
 */
export function openAuthentication(
  server: Pick<AccountServer, "secret">,
  ticket: string,
  now = Date.now(),
): AuthenticationState | undefined {
  const reading = openTicket<AuthenticationState>(ticket, { secret: server.secret, purpose: "authentication", now });
  return reading.valid ? reading.data : undefined;
}
