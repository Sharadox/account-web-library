import type { ApplicationGateOptions, ApplicationGatePass } from "@sharadox/account-web-library/application-gate/type";

/**
 * What anyone may read on a closed application: its security contact, its robots rules (which keep every crawler
 * out), its icons and Next.js's own build files (code and styles, no data). Exact paths, or folders ending in `/`.
 */
export const APPLICATION_PUBLIC_PATHS: readonly string[] = [
  "/.well-known/security.txt",
  "/robots.txt",
  "/favicon.ico",
  "/icon.svg",
  "/apple-icon.png",
  "/_next/",
];

const NO_STORE = { "cache-control": "no-store" } as const;

/** Whether a path is in a list of exact paths and folders (an entry ending in `/` holds everything under it). */
const listed = (path: string, list: readonly string[]) =>
  list.some((entry) => (entry.endsWith("/") ? path.startsWith(entry) : path === entry));

/**
 * Whether anyone may read a path of a closed application (`APPLICATION_PUBLIC_PATHS`, plus the site's own).
 *
 * @example
 * isApplicationPublicPath("/.well-known/security.txt"); // true
 * isApplicationPublicPath("/llms.txt"); // false
 */
export function isApplicationPublicPath(path: string, publicPaths: readonly string[] = []): boolean {
  return listed(path, APPLICATION_PUBLIC_PATHS) || listed(path, publicPaths);
}

const refuse = (status: number, refused: string) => Response.json({ refused }, { status, headers: NO_STORE });

/**
 * The gate of an application that opens only to the accounts its account system lets in (owner's decision,
 * 2026-12-28), for a site's proxy, before anything is drawn. In order:
 * - the public paths and the routes with a secret of their own go on, whoever asks;
 * - signed out: the API answers 401 `{ "refused": "access" }`, the router's own reads 204, any other address 307 to
 *   the account site's sign-in coming back to it (in its language, else the default one);
 * - let in: everything goes on;
 * - not let in yet (`closed`): the API answers 403 `{ "refused": "closed" }`;
 * - not let in or refused for another reason (a Ban): the application's own areas go on (their pages draw the Not
 *   Open Yet page or the banned notice), any other page is drawn as the application's home, any other file answers
 *   403 with the reason; a Ban keeps the API (its routes answer each way: a banned account may still read its data).
 * The answer is a `Response` to send, or `{ rewrite }` for a request that goes on (as it is when `null`).
 *
 * @example
 * const answer = await answerApplicationGate(request, gate);
 * if (answer instanceof Response) return answer;
 */
export async function answerApplicationGate(
  request: Request,
  options: ApplicationGateOptions,
): Promise<Response | ApplicationGatePass> {
  const url = new URL(request.url);
  const path = url.pathname;
  const go: ApplicationGatePass = { rewrite: null };
  if (isApplicationPublicPath(path, options.publicPaths) || listed(path, options.ownCheckPaths ?? [])) return go;
  const api = path === "/api" || path.startsWith("/api/");
  const first = path.split("/")[1]!;
  const locale = options.locales.isLocale(first) ? first : null;
  const access = await options.readAccess(request);
  if (!access) {
    if (api) return refuse(401, "access");
    const destination = request.headers.get("sec-fetch-dest");
    if (destination && destination !== "document") return new Response(null, { status: 204, headers: NO_STORE });
    const address = options.signInAddress(locale ?? options.locales.defaultLocale, `${path}${url.search}`);
    return new Response(null, { status: 307, headers: { location: address, ...NO_STORE } });
  }
  const entry = await options.readEntry(access);
  if (entry.allowed) return go;
  if (api) return entry.reason === "closed" ? refuse(403, "closed") : go;
  if (options.applicationPath(path)) return go;
  const page = locale && !path.split("/").pop()!.includes(".") && !/\/(?:opengraph|twitter)-image/.test(path);
  if (page) return { rewrite: `/${locale}${options.applicationHome}` };
  return refuse(403, entry.reason);
}
