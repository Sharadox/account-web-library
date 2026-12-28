import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { deleteAccess } from "@sharadox/account-web-library/access-delete";
import { hashAccessToken } from "@sharadox/account-web-library/access-token";
import {
  MAXIMUM_BROWSER_ACCOUNTS,
  accessCookieAttributes,
  accessCookieNames,
  cookieHeader,
  parseAccessTokens,
} from "@sharadox/account-web-library/access-cookie";
import { exchangeAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import { codeChallenge } from "@sharadox/account-web-library/code-challenge";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { openTicket, sealTicket } from "@sharadox/account-web-library/sealed-ticket";
import type {
  CookieReader,
  RelyingPartyServer,
  SignInCompleteInput,
  SignInCompletion,
  SignInRefusal,
  SignInStart,
  SignInStarted,
  SignInTicket,
  SignOutInput,
  SignOutResult,
  SignedInRead,
} from "@sharadox/account-web-library/relying-party/type";

/** The sealed ticket's cookie: host-only (`__Host-`: Secure, Path=/, no Domain), so only this site's host reads it. */
export const RELYING_PARTY_TICKET_COOKIE = "__Host-sign-in-ticket";

/** How long a started sign-in may take to come back, in seconds. */
export const RELYING_PARTY_TICKET_LIFETIME_SECONDS = 600;

const PURPOSE = "relying-party-sign-in";
const TICKET_ATTRIBUTES = { secure: true, httpOnly: true, sameSite: "lax", path: "/" } as const;
const random = () => randomBytes(32).toString("base64url");

/** Whether two texts are equal, in constant time. */
function same(given: string, expected: string): boolean {
  const left = Buffer.from(given);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Starts Sign In with the account site from a site on another domain (a relying party: application.micaelpires.com
 * signing in with account.sharadox.com, both on one database). Makes a PKCE S256 verifier and a `state`, seals them
 * with the back address and the locale in a host-only ticket cookie for 10 minutes (`sealed-ticket`: nothing in it
 * can be read), and answers the account site's authorization page to send the browser to.
 *
 * @example
 * const { location, ticketCookie } = startSignIn({
 *   applicationIdentifier: "micael-pires-application",
 *   authorizationAddress: "https://account.sharadox.com",
 *   returnAddress: "https://application.micaelpires.com/api/sign-in/complete",
 *   locale: "en",
 *   back: "/en/finance",
 *   sealKey: process.env.SIGN_IN_SEAL_KEY!,
 * });
 * return new Response(null, { status: 307, headers: { location, "set-cookie": ticketCookie } });
 */
export function startSignIn({
  applicationIdentifier,
  authorizationAddress,
  returnAddress,
  locale,
  back,
  sealKey,
  now = Date.now(),
}: SignInStart): SignInStarted {
  if (sealKey.length < 32) throw new Error("startSignIn: the sealKey must have at least 32 characters");
  const ticket: SignInTicket = {
    state: random(),
    codeVerifier: random(),
    applicationIdentifier,
    returnAddress,
    back,
    locale,
  };
  const sealed = sealTicket(ticket, {
    secret: sealKey,
    purpose: PURPOSE,
    lifetimeSeconds: RELYING_PARTY_TICKET_LIFETIME_SECONDS,
    now,
  });
  const location = new URL(`${authorizationAddress.replace(/\/+$/, "")}/${locale}/authorization`);
  location.search = new URLSearchParams({
    response_type: "code",
    client_id: applicationIdentifier,
    redirect_uri: returnAddress,
    state: ticket.state,
    code_challenge: codeChallenge(ticket.codeVerifier),
    code_challenge_method: "S256",
  }).toString();
  return {
    location: location.href,
    ticketCookie: cookieHeader(RELYING_PARTY_TICKET_COOKIE, sealed, {
      ...TICKET_ATTRIBUTES,
      maxAge: RELYING_PARTY_TICKET_LIFETIME_SECONDS,
    }),
  };
}

/**
 * Where to go back to: a path of this site (the callback's origin) or an address of one of the exact allowed https
 * origins, with nothing but a path, query and fragment; else the site's home.
 */
function backAddress(back: string, { returnAddress, allowedBackOrigins, home }: SignInCompleteInput): string {
  const own = new URL(returnAddress).origin;
  const relative = back.startsWith("/") && !back.startsWith("//") && !back.startsWith("/\\");
  const address = relative ? `${own}${back}` : back;
  if (!URL.canParse(address)) return home;
  const url = new URL(address);
  if (url.protocol !== "https:" || url.username || url.password) return home;
  return url.origin === own || allowedBackOrigins.includes(url.origin) ? url.href : home;
}

/**
 * Completes the sign-in on the callback route: opens the ticket (this Application's, this callback's, not expired),
 * checks the `state` against it, exchanges the code in-process (`exchangeAuthorizationCode`, the token endpoint's
 * rules: rate limit, the Application's secret when it has one, single use, PKCE) for a person's (`human`) Access of
 * the Application, then keeps its token on the browser like the account site does: `access` lists the browser's
 * accounts (newest last, `MAXIMUM_BROWSER_ACCOUNTS` at most: the oldest past it is signed out for good) and
 * `current` names the one in use, on `Domain=<cookieDomain>`, by environment (`accessCookieNames`). Goes back to the
 * ticket's back address when allowed, else home. Every failure is a refusal (with the ticket cleared), never a throw.
 *
 * @example
 * const completed = await completeSignIn(server, {
 *   url: request.url,
 *   cookies: request.cookies,
 *   sealKey,
 *   applicationIdentifier: "micael-pires-application",
 *   applicationSecret,
 *   returnAddress: "https://application.micaelpires.com/api/sign-in/complete",
 *   cookieDomain: "micaelpires.com",
 *   environment: deploymentEnvironment(process.env.VERCEL_ENV),
 *   allowedBackOrigins: ["https://application.micaelpires.com", "https://micaelpires.com"],
 *   home: "https://application.micaelpires.com/en",
 *   clientAddress,
 * });
 * const headers = new Headers({ location: completed.back });
 * for (const cookie of completed.setCookies) headers.append("set-cookie", cookie);
 * return new Response(null, { status: 303, headers });
 */
export async function completeSignIn(
  server: RelyingPartyServer,
  input: SignInCompleteInput,
): Promise<SignInCompletion> {
  const { url, cookies, sealKey, applicationIdentifier, returnAddress, home, now = Date.now() } = input;
  const clearTicket = cookieHeader(RELYING_PARTY_TICKET_COOKIE, "", { ...TICKET_ATTRIBUTES, maxAge: 0 });
  const refuse = (reason: SignInRefusal, retryAfterSeconds?: number): SignInCompletion => ({
    signedIn: false as const,
    reason,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    back: home,
    setCookies: [clearTicket],
  });
  const sealed = cookies.get(RELYING_PARTY_TICKET_COOKIE)?.value ?? "";
  const opened = openTicket<SignInTicket>(sealed, { secret: sealKey, purpose: PURPOSE, now });
  if (!opened.valid) return refuse("ticket");
  const ticket = opened.data;
  if (ticket.applicationIdentifier !== applicationIdentifier || ticket.returnAddress !== returnAddress)
    return refuse("ticket");
  const query = URL.canParse(url) ? new URL(url).searchParams : new URLSearchParams();
  if (!same(query.get("state") ?? "", ticket.state)) return refuse("state");
  if (query.has("error")) return refuse("denied");
  const code = query.get("code");
  if (!code) return refuse("code");
  try {
    const exchanged = await exchangeAuthorizationCode(server, {
      applicationIdentifier,
      code,
      codeVerifier: ticket.codeVerifier,
      ...(input.applicationSecret === undefined ? {} : { applicationSecret: input.applicationSecret }),
      clientAddress: input.clientAddress,
      now,
    });
    if (!exchanged.exchanged)
      return exchanged.reason === "rate-limit"
        ? refuse("rate-limit", exchanged.retryAfterSeconds)
        : refuse(exchanged.reason);
    const names = accessCookieNames(input.environment);
    const attributes = accessCookieAttributes({ domain: input.cookieDomain });
    const tokens = [...parseAccessTokens(cookies.get(names.access)?.value), exchanged.token];
    const dropped = tokens.slice(0, Math.max(0, tokens.length - MAXIMUM_BROWSER_ACCOUNTS));
    for (const token of dropped)
      await server.database
        .deleteFrom("access")
        .where("token_hash", "=", hashAccessToken(token))
        .where("application_id", "in", (select) =>
          select.selectFrom("application").select("id").where(identifierIs("identifier", applicationIdentifier)),
        )
        .execute();
    const accountId = (
      await server.database
        .selectFrom("access")
        .select("account_id")
        .where("id", "=", exchanged.accessId)
        .executeTakeFirstOrThrow()
    ).account_id;
    return {
      signedIn: true,
      accessId: exchanged.accessId,
      accountId,
      back: backAddress(ticket.back, input),
      setCookies: [
        cookieHeader(names.access, tokens.slice(dropped.length).join("."), attributes),
        cookieHeader(names.current, exchanged.accessId, attributes),
        clearTicket,
      ],
    };
  } catch {
    return refuse("unavailable");
  }
}

/** The browser's valid sign-ins of the Application, newest first, each with its token. */
async function readBrowserAccesses(
  server: Pick<RelyingPartyServer, "database">,
  { cookies, environment, applicationIdentifier, now = Date.now() }: SignedInRead,
): Promise<{ token: string; access: Access }[]> {
  const tokens = parseAccessTokens(cookies.get(accessCookieNames(environment).access)?.value).reverse();
  const found: { token: string; access: Access }[] = [];
  for (const token of tokens) {
    const access = await readAccess(server.database, { token, applicationIdentifier, now });
    if (access) found.push({ token, access });
  }
  return found;
}

/** The one in use among the browser's sign-ins: the `current` cookie's, else the newest. */
function inUse(found: { token: string; access: Access }[], current: string | undefined) {
  return found.find(({ access }) => access.id === current) ?? found[0];
}

/**
 * The browser's sign-in in use on this site (the `current` cookie's account, else the newest), read from the shared
 * database at every request (`readAccess`), so an Access deleted on the account site, a deleted account or another
 * environment's cookie reads nothing at once. A Ban, or a closed Application the account isn't let into, is the
 * Actions' answer: check them with `may` (or `readApplicationEntry` for the page).
 *
 * @example
 * const access = await readSignedInAccess(server, {
 *   cookies: await cookies(),
 *   environment: deploymentEnvironment(process.env.VERCEL_ENV),
 *   applicationIdentifier: "micael-pires-application",
 * });
 * if (!access) redirect("/api/sign-in/start");
 */
export async function readSignedInAccess(
  server: Pick<RelyingPartyServer, "database">,
  options: SignedInRead,
): Promise<Access | null> {
  const found = await readBrowserAccesses(server, options);
  return inUse(found, options.cookies.get(accessCookieNames(options.environment).current)?.value)?.access ?? null;
}

/**
 * Every account signed in on the browser on this site, newest first (an account menu's list; switching writes the
 * `current` cookie with the chosen Access id, `cookieHeader(names.current, access.id, accessCookieAttributes(…))`).
 *
 * @example
 * const accesses = await listSignedInAccesses(server, { cookies: await cookies(), environment, applicationIdentifier });
 */
export async function listSignedInAccesses(
  server: Pick<RelyingPartyServer, "database">,
  options: SignedInRead,
): Promise<Access[]> {
  return (await readBrowserAccesses(server, options)).map(({ access }) => access);
}

/**
 * Signs the browser out on this site: the account in use (or, with `all`, every account on it) has its Access
 * deleted in the shared database (`deleteAccess`) and its token forgotten; the other accounts stay, the newest then
 * in use. When none is left, both cookies are cleared. It never signs the browser out of the account site, a
 * session of its own.
 *
 * @example
 * const { setCookies } = await signOut(server, { cookies: await cookies(), environment, applicationIdentifier, cookieDomain: "micaelpires.com" });
 */
export async function signOut(
  server: Pick<RelyingPartyServer, "database">,
  options: SignOutInput,
): Promise<SignOutResult> {
  const names = accessCookieNames(options.environment);
  const found = await readBrowserAccesses(server, options);
  const chosen = inUse(found, options.cookies.get(names.current)?.value);
  const leaving = options.all ? found : found.filter((entry) => entry === chosen);
  for (const { access } of leaving)
    await deleteAccess(server.database, { accountId: access.accountId, accessId: access.id });
  const staying = found
    .filter((entry) => !leaving.includes(entry))
    .map(({ token }) => token)
    .reverse();
  const attributes = accessCookieAttributes({ domain: options.cookieDomain });
  const cleared = accessCookieAttributes({ domain: options.cookieDomain, maxAge: 0 });
  return {
    signedOut: leaving.length > 0,
    setCookies: [
      staying.length > 0
        ? cookieHeader(names.access, staying.join("."), attributes)
        : cookieHeader(names.access, "", cleared),
      cookieHeader(names.current, "", cleared),
    ],
  };
}

/** A cookie value decoded, or as it is when it isn't percent-encoding. */
function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * A `Request`'s cookies (its `Cookie` header) as a `CookieReader`, for code that has the Request alone: a gate's
 * `readAccess: (request) => readSignedInAccess(server, { cookies: requestCookies(request), environment, applicationIdentifier })`.
 *
 * @example
 * const access = await readSignedInAccess(server, { cookies: requestCookies(request), environment, applicationIdentifier });
 */
export function requestCookies(request: Request): CookieReader {
  const cookies = new Map<string, string>();
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (value.length > 0 && !cookies.has(name!)) cookies.set(name!, decoded(value.join("=")));
  }
  return { get: (name) => (cookies.has(name) ? { value: cookies.get(name)! } : undefined) };
}
