import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import { readAccess } from "@sharadox/account-web-library/access-read";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { createAccessDeviceShare } from "@sharadox/account-web-library/access-device-share-create";
import { readAccessDeviceShare } from "@sharadox/account-web-library/access-device-share-read";
import { setAccessKey } from "@sharadox/account-web-library/access-key-set";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { addAccountKeyPasskeyWrap } from "@sharadox/account-web-library/account-key-passkey-wrap-add";
import { deleteAccountKeyPasskeyWrap } from "@sharadox/account-web-library/account-key-passkey-wrap-delete";
import { readAccountKey } from "@sharadox/account-web-library/account-key-read";
import { setAccountKeyRecovery } from "@sharadox/account-web-library/account-key-recovery-set";
import { readAccountPublicKey } from "@sharadox/account-web-library/account-public-key-read";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { completeAuthentication } from "@sharadox/account-web-library/authentication-complete";
import { proveAuthenticationMethod } from "@sharadox/account-web-library/authentication-prove";
import { authenticationScreenView } from "@sharadox/account-web-library/authentication-screen-view";
import { startAuthentication } from "@sharadox/account-web-library/authentication-start";
import { may } from "@sharadox/account-web-library/authorization-check";
import type { KeyRouteOptions, KeyRouteResult } from "@sharadox/account-web-library/key-route-answer/type";
import { deletePasskey } from "@sharadox/account-web-library/passkey-delete";
import { completePasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-complete";
import { startPasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-start";
import type { Way } from "@sharadox/account-web-library/way/type";

type Body = Record<string, unknown>;

/** What a route's work gets. */
interface RouteContext {
  server: AccountServer;
  access: Access;
  body: Body;
  clientAddress: string;
  now: number;
}

interface Route {
  /** The Action and way the Access must be allowed (`may`); null: no Access (signing in). */
  way: { actionIdentifier: string; way: Way } | null;
  run: (context: RouteContext) => Promise<KeyRouteResult>;
}

const done = (result: unknown): KeyRouteResult => ({ status: "done", result });
const refused = (reason: string, retryAfterSeconds?: number): KeyRouteResult =>
  retryAfterSeconds === undefined ? { status: "refused", reason } : { status: "refused", reason, retryAfterSeconds };
const INPUT = refused("input");

/** The body's texts by name, or undefined when one isn't a text. */
function texts<Name extends string>(body: Body, ...names: Name[]): Record<Name, string> | undefined {
  const values = {} as Record<Name, string>;
  for (const name of names) {
    const value = body[name];
    if (typeof value !== "string") return undefined;
    values[name] = value;
  }
  return values;
}

const PASSKEY_REASONS: Record<string, string> = { invalid: "passkey-invalid", known: "passkey-known" };

const passkey: { actionIdentifier: string; way: Way } = { actionIdentifier: "passkey", way: "create" };
const key = (way: Way) => ({ actionIdentifier: "account-key", way });

/** Every route, by its path after `/api/`. */
const ROUTES: Record<string, Route> = {
  "passkey/registration/start": {
    way: passkey,
    run: async ({ server, access, now }) =>
      server.relyingParty
        ? done({
            options: await startPasskeyRegistration(server, {
              accountId: access.accountId,
              relyingParty: server.relyingParty,
              now,
            }),
          })
        : refused("passkey"),
  },
  "passkey/registration/complete": {
    way: passkey,
    run: async ({ server, access, body, now }) => {
      if (!server.relyingParty) return refused("passkey");
      const added = await completePasskeyRegistration(server, {
        accountId: access.accountId,
        relyingParty: server.relyingParty,
        response: body.response,
        required: body.required === true,
        now,
      });
      if (!added.added) return refused(PASSKEY_REASONS[added.reason] ?? added.reason);
      const { authenticationMethodId, passkeyId, prf } = added;
      return done({ authenticationMethodId, passkeyId, prf });
    },
  },
  "passkey/authentication/start": {
    way: null,
    run: async ({ server, body, clientAddress, now }) => {
      const started = await startAuthentication(server, {
        identification: { type: "passkey" },
        solution: body.solution as Solution,
        clientAddress,
        now,
      });
      if (started.status === "refused") return started;
      const { ticket, methods, passkeyOptions } = started.view;
      return done({ ticket, reference: methods[0]!.reference, options: passkeyOptions });
    },
  },
  "passkey/authentication/complete": {
    way: null,
    run: async ({ server, body, clientAddress, now }) => {
      const given = texts(body, "ticket", "reference");
      if (!given || body.response === undefined) return INPUT;
      const proven = await proveAuthenticationMethod(server, {
        ...given,
        response: body.response,
        clientAddress,
        solution: body.solution as Solution,
        now,
      });
      if (proven.status === "refused") return proven;
      const view = authenticationScreenView(proven.view);
      if (view.step !== "complete")
        return done({ step: view.step, ticket: view.ticket, rule: view.rule, methods: view.methods });
      const completed = await completeAuthentication(server, {
        ticket: view.ticket,
        solution: body.completeSolution as Solution,
        deleteAfterThirtyDays: body.deleteAfterThirtyDays === true,
        now,
      });
      if (completed.status !== "signed-in") return refused((completed as { reason: string }).reason);
      return done({
        step: "complete",
        accountId: completed.accountId,
        accessId: completed.accessId,
        token: completed.token,
        expiresAt: completed.expiresAt?.toISOString() ?? null,
      });
    },
  },
  "passkey/delete": {
    way: { actionIdentifier: "passkey", way: "delete" },
    run: async ({ server, access, body }) => {
      const given = texts(body, "authenticationMethodId");
      if (!given) return INPUT;
      const { deleted } = await deletePasskey(server.database, { accountId: access.accountId, ...given });
      return deleted ? done({ deleted }) : refused("none");
    },
  },
  "account/key/read": {
    way: key("read"),
    run: async ({ server, access }) =>
      done({ key: (await readAccountKey(server.database, { accountId: access.accountId })) ?? null }),
  },
  "account/key/create": {
    way: key("create"),
    run: async ({ server, access, body, now }) => {
      const given = texts(
        body,
        "encryptionPublicKey",
        "signingPublicKey",
        "privateKeyCiphertext",
        "recoveryWrappedKey",
      );
      if (!given) return INPUT;
      const wrap = body.passkeyWrap as { passkeyId: string; salt: string; wrappedKey: string } | undefined;
      const created = await createAccountKey(server.database, {
        accountId: access.accountId,
        ...given,
        ...(wrap === undefined ? {} : { passkeyWrap: wrap }),
        now,
      });
      if (!created.created) return refused(created.reason);
      return done({ accountKeyId: created.accountKeyId, generation: created.generation });
    },
  },
  "account/key/wrap/add": {
    way: key("write"),
    run: async ({ server, access, body, now }) => {
      const given = texts(body, "passkeyId", "salt", "wrappedKey");
      if (!given) return INPUT;
      const added = await addAccountKeyPasskeyWrap(server.database, { accountId: access.accountId, ...given, now });
      return added.added ? done({ added: true }) : refused(added.reason);
    },
  },
  "account/key/wrap/delete": {
    way: key("delete"),
    run: async ({ server, access, body }) => {
      const given = texts(body, "passkeyId");
      if (!given) return INPUT;
      const { deleted } = await deleteAccountKeyPasskeyWrap(server.database, { accountId: access.accountId, ...given });
      return deleted ? done({ deleted }) : refused("none");
    },
  },
  "account/key/recovery/set": {
    way: key("write"),
    run: async ({ server, access, body, now }) => {
      const given = texts(body, "wrappedKey");
      if (!given) return INPUT;
      const set = await setAccountKeyRecovery(server.database, { accountId: access.accountId, ...given, now });
      return set.set ? done({ set: true }) : refused(set.reason);
    },
  },
  "account/public-key/read": {
    way: key("read"),
    run: async ({ server, access, body, now }) => {
      if (typeof body.identifier !== "string") {
        const own = await readAccountKey(server.database, { accountId: access.accountId });
        return done({
          publicKey: own
            ? {
                generation: own.generation,
                encryptionPublicKey: own.encryptionPublicKey,
                signingPublicKey: own.signingPublicKey,
              }
            : null,
        });
      }
      const read = await readAccountPublicKey(server, {
        accountId: access.accountId,
        identifier: body.identifier,
        now,
      });
      return read.allowed ? done({ publicKey: read.publicKey }) : refused("rate-limit", read.retryAfterSeconds);
    },
  },
  "access/key/set": {
    way: key("write"),
    run: async ({ server, access, body, now }) => {
      const given = texts(body, "encryptionPublicKey", "signingPublicKey");
      if (!given) return INPUT;
      const set = await setAccessKey(server.database, { accessId: access.id, ...given, now });
      return set.set ? done({ set: true }) : refused(set.reason);
    },
  },
  "access/device-share/read": {
    way: key("read"),
    run: async ({ server, access }) =>
      done({ share: (await readAccessDeviceShare(server, { accessId: access.id })) ?? null }),
  },
  "access/device-share/create": {
    way: key("write"),
    run: async ({ server, access, body, now }) => {
      const given = texts(body, "share");
      if (!given) return INPUT;
      const created = await createAccessDeviceShare(server, { accessId: access.id, ...given, now });
      return created.created ? done({ created: true }) : refused(created.reason);
    },
  },
};

/**
 * Every route `answerKeyRoute` answers, by its path after `/api/` (a site mounts each, or one catch-all per prefix):
 * passkey registration, Sign In With a Passkey (for programs and agents: it answers the Access token), passkey
 * delete, the account's end-to-end keys and wraps, public keys, and an Access's own keys and device share.
 */
export const KEY_ROUTE_PATHS: readonly string[] = Object.keys(ROUTES);

/** The HTTP status of each refusal; any other is 422. */
const STATUS: Record<string, number> = {
  route: 404,
  input: 400,
  access: 401,
  authorization: 403,
  prohibition: 403,
  authentication: 403,
  action: 403,
  "rate-limit": 429,
};

/** The request's JSON object body (empty: `{}`; a GET: its query), or undefined when it isn't one. */
async function bodyOf(request: Request): Promise<Body | undefined> {
  if (request.method === "GET") return Object.fromEntries(new URL(request.url).searchParams);
  const text = await request.text();
  if (text === "") return {};
  try {
    const body = JSON.parse(text) as unknown;
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Body) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Answers one of the key routes (`KEY_ROUTE_PATHS`: `/api/passkey/…`, `/api/account/key/…`,
 * `/api/account/public-key/read`, `/api/access/key/set`, `/api/access/device-share/…`), for the site's pages and for
 * programs alike. The Access is the `Authorization: Bearer <token>` header, else the site's cookie (`cookieToken`),
 * which then needs an Origin among `origins` (a GET without one is the site's own page): a cross-site request can't use
 * the cookie. Each route checks the way it needs with `may` (passkeys: `passkey` create or delete, after a recent
 * Authentication; keys: `account-key`), except Sign In With a Passkey, which needs none. The body is JSON, sent as plain
 * text or not (no preflight); a GET read takes its query. The answer is `{ status: "done", result }` (200) or
 * `{ status: "refused", reason }` with a status that matches it (400 input, 401 no Access, 403 not allowed, 404 no such
 * route, 429 with `Retry-After`, 422 otherwise). Never cached; CORS for an allowed origin, with credentials.
 *
 * @example
 * export const POST = async (request: Request, { params }) =>
 *   answerKeyRoute(request, { server, path: (await params).path, origins, cookieToken, clientAddress: clientAddress(request.headers) });
 */
export async function answerKeyRoute(request: Request, options: KeyRouteOptions): Promise<Response> {
  const { server, path, origins, cookieToken, clientAddress, now = Date.now() } = options;
  const applicationIdentifier = options.applicationIdentifier ?? server.application.identifier;
  const origin = request.headers.get("origin");
  const cors: Record<string, string> =
    origin !== null && origins.includes(origin)
      ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" }
      : {};
  const answer = (result: KeyRouteResult) => {
    const retry: Record<string, string> =
      result.status === "refused" && result.retryAfterSeconds !== undefined
        ? { "retry-after": String(result.retryAfterSeconds) }
        : {};
    return Response.json(result, {
      status: result.status === "done" ? 200 : (STATUS[result.reason] ?? 422),
      headers: { "cache-control": "private, no-store", ...cors, ...retry },
    });
  };
  const name = path.join("/");
  const route = ROUTES[name];
  if (!route || (request.method === "GET" && !name.endsWith("/read"))) return answer(refused("route"));
  const bearer = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!bearer && cookieToken && (origin === null ? request.method !== "GET" : !origins.includes(origin)))
    return new Response(null, { status: 403, headers: { "cache-control": "private, no-store" } });
  const body = await bodyOf(request);
  if (!body) return answer(INPUT);
  let access: Access | undefined;
  if (route.way) {
    const token = bearer ?? cookieToken ?? "";
    access = await readAccess(server.database, { token, applicationIdentifier, now });
    if (!access) return answer(refused("access"));
    const allowed = await may(server.database, { access, applicationIdentifier, ...route.way, now });
    if (!allowed.allowed) return answer(refused(allowed.reason));
  }
  return answer(await route.run({ server, access: access!, body, clientAddress, now }));
}
