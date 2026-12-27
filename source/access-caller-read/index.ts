import { readAccess } from "@sharadox/account-web-library/access-read";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import type { CallerAccess, CallerAccessOptions } from "@sharadox/account-web-library/access-caller-read/type";

/** A cookie's value from the request's `Cookie` header. */
function cookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return undefined;
}

/**
 * The caller's Access on a domain's product (a sub-Application such as `calendar.<domain>`): first a Bearer token of
 * the product's own Application (an agent's or a program's), else the account site's session cookie, the one sign-in
 * of the domain (the account chosen in `current`, else the newest signed in). A Bearer token of another Application
 * is no Access here, and a Bearer header is never mixed with the cookie.
 *
 * @example
 * const { access, cookie } = await readCallerAccess(request, {
 *   database,
 *   applicationIdentifier: "calendar",
 *   parentApplicationIdentifier: "sharadox",
 *   cookieNames: { access: "__Secure-access", current: "__Secure-access-current" },
 * });
 * if (!access) return Response.json({ refused: "access" }, { status: 401 });
 */
export async function readCallerAccess(request: Request, options: CallerAccessOptions): Promise<CallerAccess> {
  const { database, applicationIdentifier, parentApplicationIdentifier, cookieNames, now = Date.now() } = options;
  const bearer = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (bearer)
    return {
      access: (await readAccess(database, { token: bearer, applicationIdentifier, now })) ?? null,
      cookie: false,
    };
  if (!cookieNames) return { access: null, cookie: false };
  const tokens = (cookie(request, cookieNames.access) ?? "").split(".").filter(Boolean).reverse();
  const current = cookie(request, cookieNames.current);
  let chosen: Access | null = null;
  for (const token of tokens) {
    const access = await readAccess(database, { token, applicationIdentifier: parentApplicationIdentifier, now });
    if (!access) continue;
    if (access.id === current) return { access, cookie: true };
    chosen ??= access;
  }
  return { access: chosen, cookie: tokens.length > 0 };
}
