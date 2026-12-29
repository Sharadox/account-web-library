/** The two Access cookies' names: `access` (one token per account signed in, joined by dots) and `current` (the Access id in use). */
export interface AccessCookieNames {
  access: string;
  current: string;
}

/** A cookie's attributes, in the shape Next.js's `cookies().set(name, value, attributes)` takes. */
export interface CookieAttributes {
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: "lax" | "strict" | "none";
  path?: string;
  /** Without it, the cookie stays on its host. */
  domain?: string;
  /** Seconds; 0 deletes the cookie. */
  maxAge?: number;
}

/** What `accessCookieAttributes` takes. */
export interface AccessCookieAttributesInput {
  /** The site's own domain (`micaelpires.com`), so every `<something>.<domain>` application shares the sign-in; undefined: host-only (a local server). */
  domain: string | undefined;
  /** Seconds (400 days by default, the most browsers keep; 0 deletes the cookie). */
  maxAge?: number;
}
