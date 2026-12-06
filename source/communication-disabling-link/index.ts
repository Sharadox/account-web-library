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
 * A sealed ticket that turns one Communication of one account off, for an email's link: it works for 60 days, can't
 * be read, and needs no Sign In.
 *
 * @example
 * const ticket = sealCommunicationDisabling(server, { accountId, identifier: "inactivity-warning", now });
 */
export function sealCommunicationDisabling(
  server: AccountServer,
  { accountId, identifier, now = Date.now() }: CommunicationDisablingTicket & { now?: number },
): string {
  const data: CommunicationDisablingTicket = { accountId, identifier };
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
 * Turns off the Communication a link's ticket names, without a Sign In (see `COMMUNICATION_DISABLING_PATH`); never one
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
  const { accountId, identifier } = reading.data;
  const account = await server.database
    .selectFrom("account")
    .select("id")
    .where("id", "=", accountId)
    .executeTakeFirst();
  if (!account) return { disabled: false, reason: "ticket" };
  const result = await disableCommunication(server.database, { accountId, identifier });
  return result.disabled ? { disabled: true, identifier } : result;
}
