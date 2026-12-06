import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { disableCommunication } from "@sharadox/account-web-library/communication-disabled";
import type {
  CommunicationDisablingTicket,
  CommunicationLinkDisabling,
} from "@sharadox/account-web-library/communication-disabling-link/type";
import { openTicket, sealTicket } from "@sharadox/account-web-library/sealed-ticket";

const PURPOSE = "communication-disabling";

/** How long a link in an email works: 60 days. */
const LIFETIME_SECONDS = 60 * 86_400;

/**
 * The route of the site that turns a Communication off from an email's link, without a Sign In: its `GET` shows a
 * button that posts the same address (mail scanners open links, and opening one must change nothing), and its `POST`
 * (the button, or a mail application's one-click unsubscribe, RFC 8058) calls `disableCommunicationFromLink` with the
 * `ticket` parameter.
 */
export const COMMUNICATION_DISABLING_PATH = "/communication-disabling";

/**
 * A sealed ticket that turns one Communication of one account off for one of its Contacts, for the link in the Email
 * sent to it: it works for 60 days, can't
 * be read, and needs no Sign In.
 *
 * @example
 * const ticket = sealCommunicationDisabling(server, { accountId, identifier: "inactivity-warning", contactId, now });
 */
export function sealCommunicationDisabling(
  server: AccountServer,
  { accountId, identifier, contactId, now = Date.now() }: CommunicationDisablingTicket & { now?: number },
): string {
  const data: CommunicationDisablingTicket = { accountId, identifier, contactId };
  return sealTicket(data, { secret: server.secret, purpose: PURPOSE, lifetimeSeconds: LIFETIME_SECONDS, now });
}

/**
 * The address of the link: the site's address (the account site, `https://account.luispiresdecor.com`), the route
 * `COMMUNICATION_DISABLING_PATH`, and the ticket.
 *
 * @example
 * communicationDisablingLink("https://account.example.com", ticket); // "https://account.example.com/communication-disabling?ticket=…"
 */
export function communicationDisablingLink(siteAddress: string, ticket: string): string {
  return `${siteAddress.replace(/\/+$/, "")}${COMMUNICATION_DISABLING_PATH}?ticket=${encodeURIComponent(ticket)}`;
}

/**
 * Turns off the Communication a link's ticket names, for the Contact its Email went to, without a Sign In (see `COMMUNICATION_DISABLING_PATH`); never one
 * about Authentication Codes. Following a link twice changes nothing.
 *
 * @example
 * const result = await disableCommunicationFromLink(server, { ticket: form.get("ticket") });
 */
export async function disableCommunicationFromLink(
  server: AccountServer,
  { ticket, now = Date.now() }: { ticket: string; now?: number },
): Promise<CommunicationLinkDisabling> {
  const reading = openTicket<CommunicationDisablingTicket>(ticket, { secret: server.secret, purpose: PURPOSE, now });
  if (!reading.valid) return { disabled: false, reason: "ticket" };
  const { accountId, identifier, contactId } = reading.data;
  const result = await disableCommunication(server.database, { accountId, identifier, type: "contact", contactId });
  if (result.disabled) return { disabled: true, identifier };
  // An account or a Contact that is gone: the ticket is no use anymore.
  return {
    disabled: false,
    reason: result.reason === "contact" || result.reason === "application-account" ? "ticket" : result.reason,
  };
}
