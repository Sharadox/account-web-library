const PREFIX = "https://*.development.";
const MAXIMUM_LENGTH = 2000;
/** A DNS label of a branch name: lowercase letters, digits and inner hyphens. */
const LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

/** The address parsed, when it is https, in its own normal form, and carries nothing but a host and a path. */
function plain(address: string): URL | undefined {
  if (address.length > MAXIMUM_LENGTH || !URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.href !== address || url.protocol !== "https:") return undefined;
  if (url.username || url.password || url.port || url.search || url.hash) return undefined;
  return url;
}

/**
 * Whether a registered return address is a branch pattern (`https://*.development.<host>/<path>`): https, one `*`
 * as its whole first label, right before `.development.`, then a host of at least two labels and a path, in its own
 * normal form (lowercase, no port, query, fragment or credentials). A pattern stands for every feature branch's
 * deployment of a site (`<feature>.development.<host>`) and is honored only off production
 * (`isRegisteredReturnAddress`). Safe in the browser.
 *
 * @example
 * isReturnAddressPattern("https://*.development.application.micaelpires.com/api/sign-in/complete"); // true
 */
export function isReturnAddressPattern(text: string): boolean {
  if (!text.startsWith(PREFIX) || text.slice(PREFIX.length).includes("*")) return false;
  const url = plain(text.replace("*", "x"));
  if (!url) return false;
  const host = url.hostname.slice("x.development.".length);
  return host.split(".").length >= 2 && host.split(".").every((label) => LABEL.test(label));
}

/**
 * Whether an address is one a branch pattern stands for: the same https host after the star and the same path,
 * exactly, in its own normal form (no query, fragment, port or credentials, nothing uppercase), the star being a
 * branch's labels (`relying-party`, or `a.b` for `a.b.development`), each lowercase letters, digits and inner
 * hyphens, never `index`. Anything that isn't a pattern matches nothing. Safe in the browser.
 *
 * @example
 * matchesReturnAddressPattern(
 *   "https://*.development.application.micaelpires.com/api/sign-in/complete",
 *   "https://finance-area.development.application.micaelpires.com/api/sign-in/complete",
 * ); // true
 */
export function matchesReturnAddressPattern(pattern: string, address: string): boolean {
  if (!isReturnAddressPattern(pattern)) return false;
  const url = plain(address);
  if (!url) return false;
  const expected = new URL(pattern.replace("*", "x"));
  const suffix = `.${expected.hostname.slice("x.".length)}`;
  if (url.pathname !== expected.pathname || !url.hostname.endsWith(suffix)) return false;
  const branch = url.hostname.slice(0, -suffix.length);
  return branch !== "index" && branch.split(".").every((label) => LABEL.test(label));
}
