import type { Kysely } from "kysely";
import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { hashAccessToken } from "@sharadox/account-web-library/access-token";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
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
  /** The Application the Access works in (the site's, or a product's for its Bearer token). */
  applicationIdentifier: string;
  body: RouteBody;
  clientAddress: string;
  now: number;
}

interface Route {
  /**
   * The Action and way the Access must be allowed (`may`); `access`: the Access alone, one that may do Actions
   * (never a `noAction` one); null: no Access (signing in).
   */
  way: { actionIdentifier: string; way: Way } | "access" | null;
  /**
   * True: a domain's product (a sub-Application's Bearer token) may call it too. Every route that changes the
   * account's keys, wraps or passkeys leaves it out, so only the site's own Accesses reach them, whatever a product
   * declares.
   */
  products?: true;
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
    products: true,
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
  // The calling Access's own keys only (its token says which): creating them asks create, as a product declares it;
  // setting them again replaces them (an agent rotating its keys), which touches nothing of the account's.
  "access/key/set": {
    way: key("create"),
    products: true,
    run: async ({ server, access, body, now }) => {
      const given = texts(body, "encryptionPublicKey", "signingPublicKey");
      if (!given) return INPUT;
      const set = await setAccessKey(server.database, { accessId: access.id, ...given, now });
      return set.set ? done({ set: true, accessId: access.id }) : refused(set.reason);
    },
  },
  // What a token is (an agent learns its own Access id, to register keys or be shared with): never a secret.
  "access/self/read": {
    way: "access",
    products: true,
    run: async ({ access, applicationIdentifier }) =>
      done({
        accessId: access.id,
        accountId: access.accountId,
        applicationIdentifier,
        type: access.type,
        createdAt: access.createdAt.toISOString(),
        expiresAt: access.expiresAt?.toISOString() ?? null,
      }),
  },
};

/**
 * The Application of a Bearer token's Access when it is the site's own or one of its sub-Applications (a domain's
 * product); otherwise the site's own, where the token then finds no Access.
 */
async function tokenApplication(
  database: Kysely<AccountDatabase>,
  { token, siteApplication }: { token: string; siteApplication: string },
): Promise<string> {
  const row = await database
    .selectFrom("access")
    .innerJoin("application", "application.id", "access.application_id")
    .leftJoin("sub_application", "sub_application.application_id", "application.id")
    .leftJoin("application as parent", "parent.id", "sub_application.parent_application_id")
    .select("application.identifier")
    .where("access.token_hash", "=", hashAccessToken(token))
    .where((expression) =>
      expression.or([
        identifierIs("application.identifier", siteApplication),
        identifierIs("parent.identifier", siteApplication),
      ]),
    )
    .executeTakeFirst();
  return row?.identifier ?? siteApplication;
}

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
 * `answerAccountKey`, the one handler of those, with the Access's own Application as the product's. The Access is
 * `readCallerAccess`'s: a Bearer token of the site's own Application or of any of its sub-Applications (a domain's
 * product, `calendar`; an Application outside that tree is no Access, 401), else the site's own session cookie,
 * `cookieNames`, which then needs an Origin among `origins` (a GET without one is the site's own page): a cross-site
 * request can't use the cookie. Each route checks the way it needs with `may` in the Access's own Application
 * (passkeys: `passkey` create or delete, after a recent Authentication; keys: `account-key`; `access/key/set`, the
 * caller's own keys, asks create and replaces them when set again), except Sign In With a Passkey, which needs none,
 * and `access/self/read` (the caller's own Access, never a secret), which needs an Access that may do Actions (never
 * `noAction`). A product's token reaches only `access/key/set`, `access/self/read`, `account/public-key/read` and
 * `ACCOUNT_KEY_PATHS`: the routes that change the account's keys, wraps or passkeys refuse it (403
 * `authorization`), whatever the product declares. The body is JSON, sent as plain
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
  const siteApplication = options.applicationIdentifier ?? server.application.identifier;
  const bearer = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  // A Bearer token's Access works in its own Application: the site's, or a product's (a sub-Application) of it.
  const applicationIdentifier = bearer
    ? await tokenApplication(server.database, { token: bearer, siteApplication })
    : siteApplication;
  const product = applicationIdentifier.toLowerCase() !== siteApplication.toLowerCase();
  if (path[0] === "account" && path[1] === "key" && ACCOUNT_KEY_PATHS[path.slice(2).join("/")])
    return answerAccountKey(request, {
      server,
      path: path.slice(2),
      origins,
      cookieNames,
      applicationIdentifier,
      parentApplicationIdentifier: siteApplication,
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
      parentApplicationIdentifier: siteApplication,
      cookieNames,
      now,
    });
    if (caller.cookie && (origin === null ? request.method !== "GET" : !origins.includes(origin)))
      return answer(refused("origin"));
    if (!caller.access) return answer(refused("access"));
    access = caller.access;
    if (product && !route.products) return answer(refused("authorization"));
  }
  const body = await readRouteBody(request);
  if (!body) return answer(INPUT);
  if (route.way === "access") {
    if (access!.noAction) return answer(refused("authorization"));
  } else if (route.way) {
    // In the Access's own Application: a product's for its token (as answerAccountKey asks), the site's otherwise.
    const allowed = await may(server.database, { access: access!, applicationIdentifier, ...route.way, now });
    if (!allowed.allowed) return answer(refused(allowed.reason));
  }
  return answer(await route.run({ server, access: access!, applicationIdentifier, body, clientAddress, now }));
}
