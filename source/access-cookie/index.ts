import type { DeploymentEnvironment } from "@sharadox/account-web-library/deployment-environment/type";
import type {
  AccessCookieAttributesInput,
  AccessCookieNames,
  CookieAttributes,
} from "@sharadox/account-web-library/access-cookie/type";

/** How long the Access cookies last, in seconds: 400 days, the most browsers keep (the Access itself never expires). */
export const ACCESS_COOKIE_MAXIMUM_AGE_SECONDS = 400 * 86_400;

/** The most accounts signed in at once on one browser (the cookie stays well under 4 KB). */
export const MAXIMUM_BROWSER_ACCOUNTS = 5;

/** An Access token: 32 random bytes in base64url (no dots, so tokens join with dots). */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * The browser's Access cookies by environment (owner's decision 2026-12-19): production's (`__Secure-access`,
 * `__Secure-access-current`) apart from every other deployment's (`__Secure-development-access`,
 * `__Secure-development-access-current`: development and the feature previews share the development database), so a
 * session of one environment is never even read by the other, though both reach every host of the domain. Each token
 * is then checked against that environment's own database. `__Secure-` keeps them on HTTPS.
 *
 * @example
 * accessCookieNames(deploymentEnvironment(process.env.VERCEL_ENV)).access; // "__Secure-access" on production
 */
export function accessCookieNames(environment: DeploymentEnvironment): AccessCookieNames {
  const prefix = environment === "production" ? "__Secure-" : "__Secure-development-";
  return { access: `${prefix}access`, current: `${prefix}access-current` };
}

/**
 * The Access cookies' attributes: `Secure`, `HttpOnly` (scripts can't read them), `SameSite=Lax`, `Path=/`, and
 * `Domain=<domain>` so a sign-in holds on every `<something>.<domain>` application of the site's domain (host-only
 * without one), for 400 days unless `maxAge` says otherwise.
 *
 * @example
 * (await cookies()).set(names.access, tokens.join("."), accessCookieAttributes({ domain: "micaelpires.com" }));
 */
export function accessCookieAttributes({
  domain,
  maxAge = ACCESS_COOKIE_MAXIMUM_AGE_SECONDS,
}: AccessCookieAttributesInput): CookieAttributes {
  const attributes: CookieAttributes = { secure: true, httpOnly: true, sameSite: "lax", path: "/" };
  return domain === undefined ? { ...attributes, maxAge } : { ...attributes, domain, maxAge };
}

/**
 * The domain the Access cookies are written for on a host: the one of the site's `domains` it is or ends in (any
 * case, a port left out), so a sign-in on one of its hosts holds on all of them; undefined elsewhere (a local server,
 * another domain), where the cookies stay on their host.
 *
 * @example
 * accessCookieDomain("development.application.micaelpires.com", ["micaelpires.com"]); // "micaelpires.com"
 */
export function accessCookieDomain(host: string | null, domains: readonly string[]): string | undefined {
  const name = (host ?? "").replace(/:\d+$/, "").toLowerCase();
  return domains.find((domain) => name === domain || name.endsWith(`.${domain}`));
}

/**
 * A `Set-Cookie` header's value: the name, the value (percent-encoded), then each attribute given.
 *
 * @example
 * headers.append("set-cookie", cookieHeader(names.access, token, accessCookieAttributes({ domain })));
 */
export function cookieHeader(name: string, value: string, attributes: CookieAttributes): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (attributes.domain !== undefined) parts.push(`Domain=${attributes.domain}`);
  if (attributes.path !== undefined) parts.push(`Path=${attributes.path}`);
  if (attributes.maxAge !== undefined) parts.push(`Max-Age=${attributes.maxAge}`);
  if (attributes.secure) parts.push("Secure");
  if (attributes.httpOnly) parts.push("HttpOnly");
  if (attributes.sameSite)
    parts.push(`SameSite=${attributes.sameSite[0]!.toUpperCase()}${attributes.sameSite.slice(1)}`);
  return parts.join("; ");
}

/**
 * The well-formed tokens of the `access` cookie's value, each once (at its newest place), at most
 * `MAXIMUM_BROWSER_ACCOUNTS`, the newest last.
 *
 * @example
 * parseAccessTokens(jar.get(names.access)?.value); // ["Qm…", "x3…"]
 */
export function parseAccessTokens(value: string | undefined): string[] {
  const tokens = (value ?? "").split(".").filter((token) => TOKEN.test(token));
  const unique = tokens.filter((token, index) => tokens.lastIndexOf(token) === index);
  return unique.slice(-MAXIMUM_BROWSER_ACCOUNTS);
}
