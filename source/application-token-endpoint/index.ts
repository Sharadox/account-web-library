import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { readApplicationCredential } from "@sharadox/account-web-library/application-credential";
import type { ApplicationTokenOptions } from "@sharadox/account-web-library/application-token-endpoint/type";
import { exchangeAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import { oauthResponse } from "@sharadox/account-web-library/oauth-response";

/** Reads a form body, or undefined when the request isn't one. */
async function readForm(request: Request): Promise<URLSearchParams | undefined> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/x-www-form-urlencoded")) return undefined;
  return new URLSearchParams(await request.text());
}

/**
 * The OAuth token endpoint of Sign In with… (a Route Handler's body): `grant_type=authorization_code` with `code`,
 * `code_verifier` and the Application's key (`client_id`, or HTTP Basic with its secret). Answers
 * `{ access_token, token_type: "Bearer", expires_in }`, or RFC 6749's errors (`invalid_request`,
 * `unsupported_grant_type`, `invalid_client` 401, `invalid_grant`), or `slow_down` with 429 and `Retry-After`.
 * No refresh tokens: when the Access ends, the Application signs in again.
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
  if (form.get("grant_type") !== "authorization_code") return oauthResponse({ error: "unsupported_grant_type" }, 400);
  const code = form.get("code");
  const codeVerifier = form.get("code_verifier");
  const credential = readApplicationCredential(request.headers, form);
  if (!code || !codeVerifier || !credential) return oauthResponse({ error: "invalid_request" }, 400);
  const result = await exchangeAuthorizationCode(server, { ...credential, code, codeVerifier, clientAddress, now });
  if (result.exchanged)
    return oauthResponse({
      access_token: result.token,
      token_type: "Bearer",
      expires_in: Math.floor((result.expiresAt.getTime() - now) / 1000),
    });
  switch (result.reason) {
    case "rate-limit":
      return oauthResponse({ error: "slow_down" }, 429, { "retry-after": String(result.retryAfterSeconds) });
    case "code":
      return oauthResponse({ error: "invalid_grant" }, 400);
    default:
      return oauthResponse({ error: "invalid_client" }, 401);
  }
}
