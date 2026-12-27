import type { PasskeyRelyingParty } from "@sharadox/account-web-library/passkey-relying-party/type";

/**
 * The relying party of a site's passkeys, from the site's address: the registrable domain (its last two labels:
 * `sharadox.com` for `account.sharadox.com`, `calendar.sharadox.com` and every branch's host alike, so a passkey made
 * on the account site works on every product of the domain; `localhost` or an IP address as it is), the name an
 * authenticator shows, and the origins allowed to answer: the site's own, then any other given (another product
 * whose pages ask for the same passkeys), each once.
 *
 * @example
 * const relyingParty = passkeyRelyingParty({ address: "https://development.calendar.sharadox.com", name: "Sharadox" });
 * // { identifier: "sharadox.com", name: "Sharadox", origins: ["https://development.calendar.sharadox.com"] }
 */
export function passkeyRelyingParty({
  address,
  name,
  origins = [],
}: {
  address: string;
  name: string;
  origins?: readonly string[];
}): PasskeyRelyingParty {
  const { hostname, origin } = new URL(address);
  const labels = hostname.split(".");
  const identifier = /^[\d.]+$/.test(hostname) ? hostname : labels.slice(-2).join(".");
  return { identifier, name, origins: [...new Set([origin, ...origins])] };
}
