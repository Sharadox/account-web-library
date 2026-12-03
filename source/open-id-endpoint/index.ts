import { addressGroup } from "@sharadox/protection-web-library/address-group";
import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import { clientAddress } from "@sharadox/web-library/request/client-address";
import { accountClaims } from "@sharadox/account-web-library/account-claim";
import { accountTables, signInLimits } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { checkAccess } from "@sharadox/account-web-library/access-check";
import { issueAgentToken } from "@sharadox/account-web-library/agent-account";
import { readScope, STANDARD_SCOPES } from "@sharadox/account-web-library/authorization-request";
import { authenticateClient } from "@sharadox/account-web-library/client-authentication";
import type { ClientHolder } from "@sharadox/account-web-library/client-authentication/type";
import { exchangeDeviceCode, startDeviceAuthorization } from "@sharadox/account-web-library/device-authorization";
import { createIdentityToken } from "@sharadox/account-web-library/identity-token";
import type { EndpointOptions } from "@sharadox/account-web-library/open-id-endpoint/type";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";
import { hashSessionToken } from "@sharadox/account-web-library/session-token";
import { publicSigningKeys } from "@sharadox/account-web-library/signing-key";
import { exchangeAuthorizationCode, refreshTokens, revokeClientGrant } from "@sharadox/account-web-library/token-grant";

/** The largest request read: a signature and a few short fields. */
const BODY_BYTES = 16_000;
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
const FORM = "application/x-www-form-urlencoded";

/** Every address, under the account site's own. */
const PATH = {
  authorization: "/api/oauth/authorize",
  deviceAuthorization: "/api/oauth/device-authorization",
  /** The page where the person types the code. */
  device: "/device",
  token: "/api/oauth/token",
  userInformation: "/api/oauth/user-information",
  keys: "/api/oauth/keys",
  introspection: "/api/oauth/introspection",
  revocation: "/api/oauth/revocation",
  signOut: "/api/oauth/sign-out",
};

const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
const refuse = (error: string, status = 400, headers: Record<string, string> = {}) =>
  answer({ error }, status, headers);
const bearerRefusal = (error: string, status: number) =>
  refuse(error, status, { "www-authenticate": `Bearer error="${error}"` });

/** The request's form, when it is one and small; read no further than allowed. */
async function readForm(request: Request): Promise<URLSearchParams | undefined> {
  const type = (request.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== FORM || !request.body || Number(request.headers.get("content-length") ?? 0) > BODY_BYTES)
    return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > BODY_BYTES) return undefined;
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

/** What every form endpoint does first: the limit, the form, and who is asking. */
async function withClient(
  server: AccountServer,
  request: Request,
  { issuer }: EndpointOptions,
  path: string,
  work: (fields: URLSearchParams, holder: ClientHolder) => Promise<Response>,
): Promise<Response> {
  const rate = await limitRate(
    server.database,
    [
      {
        key: `client-request:${addressGroup(clientAddress(request.headers))}`,
        rule: signInLimits(server).clientRequestsPerAddress,
      },
    ],
    { secret: deriveSecret(server.secret, "rate-limit") },
  );
  if (!rate.allowed) return refuse("slow_down", 429, { "retry-after": String(Math.ceil(rate.retryAfterSeconds)) });
  const fields = await readForm(request);
  if (!fields) return refuse("invalid_request");
  const client = await authenticateClient(accountTables(server), { fields, audience: [issuer, `${issuer}${path}`] });
  return client.authenticated ? work(fields, client.holder) : refuse("invalid_client", 401);
}

/**
 * The discovery document (`/.well-known/openid-configuration` and `/.well-known/oauth-authorization-server`): where
 * everything is and what is supported.
 *
 * @example
 * export const GET = async () => answerDiscovery({ issuer: "https://account.example.com" });
 */
export function answerDiscovery({ issuer }: EndpointOptions): Response {
  return Response.json({
    issuer,
    authorization_endpoint: `${issuer}${PATH.authorization}`,
    token_endpoint: `${issuer}${PATH.token}`,
    userinfo_endpoint: `${issuer}${PATH.userInformation}`,
    jwks_uri: `${issuer}${PATH.keys}`,
    introspection_endpoint: `${issuer}${PATH.introspection}`,
    revocation_endpoint: `${issuer}${PATH.revocation}`,
    end_session_endpoint: `${issuer}${PATH.signOut}`,
    scopes_supported: STANDARD_SCOPES,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    device_authorization_endpoint: `${issuer}${PATH.deviceAuthorization}`,
    grant_types_supported: ["authorization_code", "refresh_token", "client_credentials", DEVICE_GRANT],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["ES256"],
    token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
    token_endpoint_auth_signing_alg_values_supported: ["ES256"],
    introspection_endpoint_auth_methods_supported: ["private_key_jwt"],
    introspection_endpoint_auth_signing_alg_values_supported: ["ES256"],
    code_challenge_methods_supported: ["S256"],
    prompt_values_supported: ["none", "login", "consent", "select_account"],
    authorization_response_iss_parameter_supported: true,
    backchannel_logout_supported: true,
    backchannel_logout_session_supported: true,
  });
}

/**
 * The public keys that check our tokens (JWKS).
 *
 * @example
 * export const GET = async () => answerKeys(await accountServer());
 */
export async function answerKeys(server: AccountServer): Promise<Response> {
  return Response.json(await publicSigningKeys(accountTables(server)));
}

/**
 * The token endpoint: codes and refresh tokens for new tokens, and an agent's own token.
 *
 * @example
 * export const POST = async (request: Request) => answerToken(await accountServer(), request, { issuer });
 */
export async function answerToken(
  server: AccountServer,
  request: Request,
  options: EndpointOptions,
): Promise<Response> {
  return withClient(server, request, options, PATH.token, async (fields, holder) => {
    const kind = fields.get("grant_type");
    if (!kind) return refuse("invalid_request");
    const database = accountTables(server);
    if (holder.kind === "agent") {
      if (kind !== "client_credentials") return refuse("unauthorized_client");
      const scope = await readScope(database, fields.get("scope"));
      // Permissions only: an agent isn't a person to be known.
      if (!scope || scope.some((value) => STANDARD_SCOPES.includes(value))) return refuse("invalid_scope");
      const issued = await issueAgentToken(database, { agentId: holder.accountId, scope });
      return answer({
        token_type: "Bearer",
        access_token: issued.accessToken,
        expires_in: issued.expiresInSeconds,
        scope: scope.join(" "),
      });
    }
    if (kind === "client_credentials") return refuse("unauthorized_client");
    let result;
    if (kind === "authorization_code") {
      const code = fields.get("code");
      const redirectAddress = fields.get("redirect_uri");
      const codeVerifier = fields.get("code_verifier");
      if (!code || !redirectAddress || !codeVerifier) return refuse("invalid_request");
      result = await exchangeAuthorizationCode(database, {
        clientId: holder.id,
        code,
        redirectAddress,
        codeVerifier,
      });
    } else if (kind === "refresh_token") {
      const refreshToken = fields.get("refresh_token");
      if (!refreshToken) return refuse("invalid_request");
      result = await refreshTokens(database, { clientId: holder.id, refreshToken });
    } else if (kind === DEVICE_GRANT) {
      const deviceCode = fields.get("device_code");
      if (!deviceCode) return refuse("invalid_request");
      result = await exchangeDeviceCode(database, { clientId: holder.id, deviceCode });
    } else return refuse("unsupported_grant_type");
    if (!result.granted) return refuse(result.error);
    return answer({
      token_type: "Bearer",
      access_token: result.accessToken,
      expires_in: result.expiresInSeconds,
      ...(result.refreshToken ? { refresh_token: result.refreshToken } : {}),
      scope: result.scope.join(" "),
      ...(result.scope.includes("openid")
        ? {
            id_token: await createIdentityToken(database, {
              secret: server.secret,
              issuer: options.issuer,
              clientKey: holder.key,
              ...result,
            }),
          }
        : {}),
    });
  });
}

/**
 * The device authorization endpoint (RFC 8628): a program without a browser asks to act for a person, who allows it on
 * the account site. Never for our own applications, so nobody passes for one.
 *
 * @example
 * export const POST = async (request: Request) => answerDeviceAuthorization(await accountServer(), request, { issuer });
 */
export async function answerDeviceAuthorization(
  server: AccountServer,
  request: Request,
  options: EndpointOptions,
): Promise<Response> {
  return withClient(server, request, options, PATH.deviceAuthorization, async (fields, holder) => {
    if (holder.kind !== "client" || holder.trusted) return refuse("unauthorized_client");
    const scope = await readScope(accountTables(server), fields.get("scope"));
    if (!scope) return refuse("invalid_scope");
    const started = await startDeviceAuthorization(server, {
      clientId: holder.id,
      scope,
      address: clientAddress(request.headers),
      userAgent: request.headers.get("user-agent"),
    });
    const page = `${options.issuer}${PATH.device}`;
    return answer({
      device_code: started.deviceCode,
      user_code: started.userCode,
      verification_uri: page,
      verification_uri_complete: `${page}?code=${started.userCode}`,
      expires_in: started.expiresInSeconds,
      interval: started.intervalSeconds,
    });
  });
}

/**
 * The user information endpoint: what an access token's holder may know about the account.
 *
 * @example
 * export const GET = async (request: Request) => answerUserInformation(await accountServer(), request);
 */
export async function answerUserInformation(server: AccountServer, request: Request): Promise<Response> {
  const token = /^Bearer ([A-Za-z0-9_-]{1,200})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return bearerRefusal("invalid_token", 401);
  const database = accountTables(server);
  const access = await checkAccess(database, { token, application: "account" });
  if (!access.active) return bearerRefusal("invalid_token", 401);
  if (!access.scope.includes("openid")) return bearerRefusal("insufficient_scope", 403);
  return answer(await accountClaims(database, { accountId: access.accountId, scope: access.scope }));
}

/**
 * The introspection endpoint: what a token allows in the application asking, now. Only for our own applications, and
 * only once they prove who they are.
 *
 * @example
 * export const POST = async (request: Request) => answerIntrospection(await accountServer(), request, { issuer });
 */
export async function answerIntrospection(
  server: AccountServer,
  request: Request,
  options: EndpointOptions,
): Promise<Response> {
  return withClient(server, request, options, PATH.introspection, async (fields, holder) => {
    const database = accountTables(server);
    const application =
      holder.kind === "client" && holder.proved && holder.trusted
        ? await database
            .selectFrom("client")
            .innerJoin("application", "application.id", "client.application_id")
            .select("application.key")
            .where("client.id", "=", holder.id)
            .executeTakeFirst()
        : undefined;
    if (!application) return refuse("invalid_client", 401);
    const token = fields.get("token");
    if (!token) return refuse("invalid_request");
    const resource = fields.get("resource");
    const access = await checkAccess(database, {
      token,
      application: application.key,
      ...(resource ? { resource } : {}),
    });
    if (!access.active) return answer({ active: false });
    return answer({
      active: true,
      token_type: "Bearer",
      iss: options.issuer,
      sub: access.accountId,
      ...(access.ownerId ? { owner: access.ownerId } : {}),
      ...(access.client ? { client_id: access.client.key } : {}),
      // Someone else's program acts for that person.
      ...(access.client && !access.client.trusted ? { act: { sub: access.client.key } } : {}),
      scope: access.scope.join(" "),
      exp: Math.floor(access.expiresAt.getTime() / 1000),
      permissions: access.permissions,
    });
  });
}

/**
 * The revocation endpoint: a client gives back a token, and the grant it came from goes with it. Says nothing about
 * tokens it doesn't know.
 *
 * @example
 * export const POST = async (request: Request) => answerRevocation(await accountServer(), request, { issuer });
 */
export async function answerRevocation(
  server: AccountServer,
  request: Request,
  options: EndpointOptions,
): Promise<Response> {
  return withClient(server, request, options, PATH.revocation, async (fields, holder) => {
    const token = fields.get("token");
    if (!token) return refuse("invalid_request");
    if (holder.kind !== "client") return refuse("unauthorized_client");
    const database = accountTables(server);
    const hash = hashSessionToken(token);
    const grant = await database
      .selectFrom("client_grant")
      .select(["id", "account_id"])
      .where("client_id", "=", holder.id)
      .where("revoked_at", "is", null)
      .where((where) =>
        where.or([
          where(
            "id",
            "in",
            where
              .selectFrom("access_token")
              .select("grant_id")
              .where("token_hash", "=", hash)
              .$castTo<{ grant_id: string }>(),
          ),
          where("id", "in", where.selectFrom("refresh_token").select("grant_id").where("token_hash", "=", hash)),
        ]),
      )
      .executeTakeFirst();
    if (grant)
      await database
        .transaction()
        .execute((transaction) =>
          revokeClientGrant(transaction, { grantId: grant.id, accountId: grant.account_id, reason: "client" }),
        );
    return new Response(null, { status: 200, headers: { "cache-control": "no-store" } });
  });
}
