import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import { readCallerAccess } from "@sharadox/account-web-library/access-caller-read";
import { ACCOUNT_KEY_PATHS, answerAccountKey } from "@sharadox/account-web-library/account-key-answer";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { setAccessKey } from "@sharadox/account-web-library/access-key-set";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { addAccountKeyPasskeyWrap } from "@sharadox/account-web-library/account-key-passkey-wrap-add";
import { deleteAccountKeyPasskeyWrap } from "@sharadox/account-web-library/account-key-passkey-wrap-delete";
import { setAccountKeyRecovery } from "@sharadox/account-web-library/account-key-recovery-set";
import { findAccountPublicKey, readAccountPublicKey } from "@sharadox/account-web-library/account-public-key-read";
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
import {
  corsHeaders,
  done,
  readRouteBody,
  readRouteTexts,
  refused,
  routeResponse,
} from "@sharadox/account-web-library/route-answer";
import type { RouteBody } from "@sharadox/account-web-library/route-answer/type";

/** What a route's work gets. */
interface RouteContext {
  server: AccountServer;
  access: Access;
  body: RouteBody;
  clientAddress: string;
  now: number;
}

interface Route {
  /** The Action and way the Access must be allowed (`may`); null: no Access (signing in). */
  way: { actionIdentifier: string; way: Way } | null;
  run: (context: RouteContext) => Promise<KeyRouteResult>;
}

const INPUT = refused("input");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texts = readRouteTexts;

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
      const { identifier, account } = body;
      // Without either, the caller's own keys (no limit).
      if (identifier === undefined && account === undefined)
        return done({ publicKey: await findAccountPublicKey(server, { account: access.accountId }) });
      if (
        identifier === undefined
          ? typeof account !== "string" || !UUID.test(account)
          : typeof identifier !== "string" || account !== undefined
      )
        return INPUT;
      const read = await readAccountPublicKey(server, {
        accountId: access.accountId,
        ...(typeof identifier === "string" ? { identifier } : { account: account as string }),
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
};

/**
 * Every route `answerKeyRoute` answers, by its path after `/api/` (a site mounts them with one catch-all,
 * `src/app/api/[...path]/route.ts`, or one per prefix): passkey registration, Sign In With a Passkey (for programs and
 * agents: it answers the Access token), passkey delete, the account's end-to-end keys and wraps, public keys, an
 * Access's own keys, and `account/key/…` of `ACCOUNT_KEY_PATHS`, which `answerAccountKey` answers (the routes the
 * domain's products call cross-origin to open the account's keys).
 */
export const KEY_ROUTE_PATHS: readonly string[] = [
  ...Object.keys(ROUTES),
  ...Object.keys(ACCOUNT_KEY_PATHS).map((path) => `account/key/${path}`),
];

/**
 * Answers one of the key routes (`KEY_ROUTE_PATHS`: `/api/passkey/…`, `/api/account/key/…`,
 * `/api/account/public-key/read`, `/api/access/key/set`), for the account site's pages and for programs alike; the
 * paths of `ACCOUNT_KEY_PATHS` under `/api/account/key/` (read, device-share, the passkey that opens the data) go to
 * `answerAccountKey`, the one handler of those, with the account site's Application as the product's own. The Access is `readCallerAccess`'s (a Bearer token, else the site's session cookie, `cookieNames`),
 * which then needs an Origin among `origins` (a GET without one is the site's own page): a cross-site request can't use
 * the cookie. Each route checks the way it needs with `may` (passkeys: `passkey` create or delete, after a recent
 * Authentication; keys: `account-key`), except Sign In With a Passkey, which needs none. The body is JSON, sent as plain
 * text or not (no preflight); a GET read takes its query. The answer is `{ status: "done", result }` (200) or
 * `{ status: "refused", reason }` with a status that matches it (400 input, 401 no Access, 403 not allowed, 404 no such
 * route, 429 with `Retry-After`, 422 otherwise). Never cached; CORS for an allowed origin, with credentials.
 *
 * @example
 * export const POST = async (request: Request, { params }) =>
 *   answerKeyRoute(request, { server, path: (await params).path, origins, cookieNames, clientAddress: clientAddress(request.headers) });
 */
export async function answerKeyRoute(request: Request, options: KeyRouteOptions): Promise<Response> {
  const { server, path, origins, cookieNames, clientAddress, now = Date.now() } = options;
  const applicationIdentifier = options.applicationIdentifier ?? server.application.identifier;
  if (path[0] === "account" && path[1] === "key" && ACCOUNT_KEY_PATHS[path.slice(2).join("/")])
    return answerAccountKey(request, {
      server,
      path: path.slice(2),
      origins,
      cookieNames,
      applicationIdentifier,
      parentApplicationIdentifier: applicationIdentifier,
      clientAddress,
      now,
    });
  const origin = request.headers.get("origin");
  const cors = corsHeaders(origin, origins);
  const answer = (result: KeyRouteResult) => routeResponse(result, cors);
  const name = path.join("/");
  const route = ROUTES[name];
  if (!route || (request.method === "GET" && !name.endsWith("/read"))) return answer(refused("route"));
  let access: Access | null = null;
  if (route.way) {
    const caller = await readCallerAccess(request, {
      database: server.database,
      applicationIdentifier,
      parentApplicationIdentifier: applicationIdentifier,
      cookieNames,
      now,
    });
    if (caller.cookie && (origin === null ? request.method !== "GET" : !origins.includes(origin)))
      return answer(refused("origin"));
    if (!caller.access) return answer(refused("access"));
    access = caller.access;
  }
  const body = await readRouteBody(request);
  if (!body) return answer(INPUT);
  if (route.way) {
    const allowed = await may(server.database, { access: access!, applicationIdentifier, ...route.way, now });
    if (!allowed.allowed) return answer(refused(allowed.reason));
  }
  return answer(await route.run({ server, access: access!, body, clientAddress, now }));
}
