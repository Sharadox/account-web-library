import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { readApplicationCredential } from "@sharadox/account-web-library/application-credential";
import type { ApplicationTokenOptions } from "@sharadox/account-web-library/application-token-endpoint/type";
import { exchangeAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import { oauthResponse } from "@sharadox/account-web-library/oauth-response";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { limitApplicationRequest } from "@sharadox/account-web-library/application-request-limit";
import { verifyApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";

/**
 * How long an Application's own Access from `client_credentials` lasts: an hour, then it asks for another.
 *
 * @example
 * CLIENT_CREDENTIALS_LIFETIME_SECONDS; // 3600
 */
export const CLIENT_CREDENTIALS_LIFETIME_SECONDS = 3600;

/**
 * `client_credentials` (RFC 6749, 4.4): a confidential Application, by its key and secret, gets an Access of its own
 * (type `application`) for its owner's account, in itself alone, for an hour, that may do no Action at all
 * (`noAction`): for now it only sends Communications (`answerCommunicationSend`). Scopes aren't given this way.
 */
async function grantClientCredentials(
  server: AccountServer,
  form: URLSearchParams,
  headers: Headers,
  { clientAddress, now }: { clientAddress: string; now: number },
): Promise<Response> {
  const credential = readApplicationCredential(headers, form);
  if (!credential) return oauthResponse({ error: "invalid_request" }, 400);
  const limit = await limitApplicationRequest(server, { clientAddress, now });
  if (!limit.allowed)
    return oauthResponse({ error: "slow_down" }, 429, { "retry-after": String(limit.retryAfterSeconds) });
  const application = await server.database
    .selectFrom("application")
    .select(["id", "owner_account_id"])
    .where(identifierIs("identifier", credential.applicationIdentifier))
    .executeTakeFirst();
  if (
    !application ||
    (await verifyApplicationSecret(server.database, {
      applicationId: application.id,
      secret: credential.applicationSecret ?? "",
    })) !== "valid"
  )
    return oauthResponse({ error: "invalid_client" }, 401);
  if (form.has("scope")) return oauthResponse({ error: "invalid_scope" }, 400);
  const { token } = await createAccess(server.database, {
    type: "application",
    accountId: application.owner_account_id,
    applicationId: application.id,
    expiresAt: new Date(now + CLIENT_CREDENTIALS_LIFETIME_SECONDS * 1000),
    noAction: true,
    now,
  });
  return oauthResponse({ access_token: token, token_type: "Bearer", expires_in: CLIENT_CREDENTIALS_LIFETIME_SECONDS });
}

/** Reads a form body, or undefined when the request isn't one. */
async function readForm(request: Request): Promise<URLSearchParams | undefined> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/x-www-form-urlencoded")) return undefined;
  return new URLSearchParams(await request.text());
}

/**
 * The OAuth token endpoint of Sign In with… (a Route Handler's body): `grant_type=authorization_code` with `code`,
 * `code_verifier` and the Application's key (`client_id`, or HTTP Basic with its secret), answering
 * `{ access_token, token_type: "Bearer" }`; or `grant_type=client_credentials` with a confidential Application's key and
 * secret (HTTP Basic or the form), answering its own Access (type `application`, for its owner's account, in that
 * Application alone) as `{ access_token, token_type: "Bearer", expires_in: 3600 }`, for machine calls such as
 * `answerCommunicationSend`. Otherwise RFC 6749's errors (`invalid_request`, `unsupported_grant_type`,
 * `invalid_client` 401, `invalid_grant`, `invalid_scope`: no scopes by `client_credentials`), or `slow_down` with 429
 * and `Retry-After`. No refresh tokens: when the Access ends, the Application signs in again.
 *
 * @example
 * export const POST = (request: Request) => handleApplicationTokenRequest(server, request, { clientAddress: ipAddress(request) });
 */
export async function handleApplicationTokenRequest(
  server: AccountServer,
  request: Request,
  { clientAddress, now = Date.now() }: ApplicationTokenOptions,
): Promise<Response> {
  const form = await readForm(request);
  if (!form) return oauthResponse({ error: "invalid_request" }, 400);
  if (form.get("grant_type") === "client_credentials")
    return grantClientCredentials(server, form, request.headers, { clientAddress, now });
  if (form.get("grant_type") !== "authorization_code") return oauthResponse({ error: "unsupported_grant_type" }, 400);
  const code = form.get("code");
  const codeVerifier = form.get("code_verifier");
  const credential = readApplicationCredential(request.headers, form);
  if (!code || !codeVerifier || !credential) return oauthResponse({ error: "invalid_request" }, 400);
  const result = await exchangeAuthorizationCode(server, { ...credential, code, codeVerifier, clientAddress, now });
  if (result.exchanged) return oauthResponse({ access_token: result.token, token_type: "Bearer" });
  switch (result.reason) {
    case "rate-limit":
      return oauthResponse({ error: "slow_down" }, 429, { "retry-after": String(result.retryAfterSeconds) });
    case "code":
      return oauthResponse({ error: "invalid_grant" }, 400);
    default:
      return oauthResponse({ error: "invalid_client" }, 401);
  }
}
