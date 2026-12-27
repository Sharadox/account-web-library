import { readCallerAccess } from "@sharadox/account-web-library/access-caller-read";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { createAccessDeviceShare } from "@sharadox/account-web-library/access-device-share-create";
import { readAccessDeviceShare } from "@sharadox/account-web-library/access-device-share-read";
import type { AccountKeyAnswerContext } from "@sharadox/account-web-library/account-key-answer/type";
import { readAccountKey } from "@sharadox/account-web-library/account-key-read";
import { may } from "@sharadox/account-web-library/authorization-check";
import type { Way } from "@sharadox/account-web-library/way/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { startPasskeyUnlock } from "@sharadox/account-web-library/passkey-unlock-start";
import { verifyPasskeyUnlock } from "@sharadox/account-web-library/passkey-unlock-verify";
import {
  corsHeaders,
  done,
  readRouteBody,
  readRouteTexts,
  refused,
  routeResponse,
} from "@sharadox/account-web-library/route-answer";
import type { RouteBody, RouteResult } from "@sharadox/account-web-library/route-answer/type";

interface Context {
  server: AccountServer;
  access: Access;
  body: RouteBody;
  clientAddress: string;
  now: number;
}

/**
 * Every path `answerAccountKey` serves, after `/api/account/key/`, with its method: what a product's page needs to
 * open the account's keys (with a passkey, the recovery phrase, or this device kept unlocked).
 */
export const ACCOUNT_KEY_PATHS: Readonly<Record<string, "GET" | "POST">> = {
  read: "GET",
  "device-share/create": "POST",
  "device-share/read": "GET",
  "passkey/authentication/start": "POST",
  "passkey/authentication/verify": "POST",
};

/**
 * The way of the `account-key` Action each path needs, as the Encryption area's screens ask it: reading for reading
 * and unlocking, creating for keeping a device share.
 */
const ACCOUNT_KEY_WAYS: Readonly<Record<string, Way>> = {
  read: "read",
  "device-share/create": "create",
  "device-share/read": "read",
  "passkey/authentication/start": "read",
  "passkey/authentication/verify": "read",
};

const ROUTES: Record<string, (context: Context) => Promise<RouteResult>> = {
  read: async ({ server, access }) =>
    done({
      accountId: access.accountId,
      accessId: access.id,
      key: (await readAccountKey(server.database, { accountId: access.accountId })) ?? null,
    }),
  "device-share/create": async ({ server, access, body, now }) => {
    const given = readRouteTexts(body, "share");
    if (!given) return refused("input");
    const created = await createAccessDeviceShare(server, { accessId: access.id, ...given, now });
    return created.created ? done({ created: true }) : refused(created.reason);
  },
  "device-share/read": async ({ server, access }) =>
    done({ share: (await readAccessDeviceShare(server, { accessId: access.id })) ?? null }),
  "passkey/authentication/start": async ({ server, access, body, clientAddress, now }) => {
    if (body.passkeyId !== undefined && typeof body.passkeyId !== "string") return refused("input");
    const started = await startPasskeyUnlock(server, {
      accountId: access.accountId,
      ...(body.passkeyId === undefined ? {} : { passkeyId: body.passkeyId }),
      clientAddress,
      now,
    });
    return started.status === "started" ? done({ options: started.options }) : started;
  },
  "passkey/authentication/verify": async ({ server, access, body }) => {
    if (body.response === undefined) return refused("input");
    const verified = await verifyPasskeyUnlock(server, { accountId: access.accountId, response: body.response });
    return verified.verified ? done({ passkeyId: verified.passkeyId }) : refused("incorrect");
  },
};

/**
 * Answers the account's key routes on the account site (`/api/account/key/[...path]`, export it as both `GET` and
 * `POST`, or through `answerKeyRoute`), for the account site's own pages and for the domain's products on the same
 * branch (`calendar.<domain>`, `credentials.<domain>`), which call it cross-origin with the browser's cookies: the
 * products keep no root secret, server or database for the keys. It serves `read` (the account and Access
 * unlocking, and the account's keys: public keys, the private keys sealed, the wraps; null before encryption is set
 * up), `device-share/create` and `device-share/read` (this Access's half of "Keep This Device Unlocked"),
 * `passkey/authentication/start` and `passkey/authentication/verify` (a passkey of the account's own, its ceremony
 * run on the product's page, to open the account key with its PRF output, which never leaves the browser). The
 * caller is `readCallerAccess`'s (a Bearer token, else the session cookie). Refused in order: 401 no Access, 404 no
 * such path, 405 another method (with `Allow`), 400 a bad body; a change (POST) carrying an Origin must come from
 * `origins`, the exact list of the account site's own origin and `productOrigins` on the same branch, and one with the
 * cookie must carry one (403); then the Access must be allowed the `account-key` Action (`may`, 403 with its reason):
 * `read` for `read`, `device-share/read` and the passkey routes, `create` for `device-share/create`, in the Access's
 * own Application (the account site's for its sign-in; the product's for a Bearer token, so a product declares
 * `account-key` with `create` and `read` for its agents and programs, and an Access narrowed to other Authorizations
 * gets nothing). Only simple requests are needed (GET, or POST with a plain-text JSON body), so no
 * preflight. Never cached; CORS with credentials for an allowed origin only.
 *
 * @example
 * const origins = [accountOrigin, ...productOrigins(accountOrigin, ["calendar", "credentials"])];
 * const answer = async (request: Request, { params }: { params: Promise<{ path: string[] }> }) =>
 *   answerAccountKey(request, {
 *     server, path: (await params).path, origins, cookieNames,
 *     applicationIdentifier: "sharadox", parentApplicationIdentifier: "sharadox",
 *     clientAddress: clientAddress(request.headers),
 *   });
 * export { answer as GET, answer as POST };
 */
export async function answerAccountKey(request: Request, context: AccountKeyAnswerContext): Promise<Response> {
  const { server, path, origins, clientAddress, now = Date.now() } = context;
  const origin = request.headers.get("origin");
  const cors = corsHeaders(origin, origins);
  const { access, cookie } = await readCallerAccess(request, { database: server.database, ...context, now });
  if (!access) return routeResponse(refused("access"), cors);
  const name = path.join("/");
  const method = ACCOUNT_KEY_PATHS[name];
  if (!method) return routeResponse(refused("route"), cors);
  if (request.method !== method) return routeResponse(refused("method"), { ...cors, allow: method });
  const body = await readRouteBody(request);
  if (!body) return routeResponse(refused("input"), cors);
  if (method === "POST" && (origin === null ? cookie : !origins.includes(origin)))
    return routeResponse(refused("origin"), cors);
  // The Access's own Application decides: the account site's for its sign-in, the product's for its Bearer tokens.
  const allowed = await may(server.database, {
    access,
    applicationIdentifier: cookie ? context.parentApplicationIdentifier : context.applicationIdentifier,
    actionIdentifier: "account-key",
    way: ACCOUNT_KEY_WAYS[name]!,
    now,
  });
  if (!allowed.allowed) return routeResponse(refused(allowed.reason), cors);
  return routeResponse(await ROUTES[name]!({ server, access, body, clientAddress, now }), cors);
}
