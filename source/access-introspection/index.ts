import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { readApplicationCredential } from "@sharadox/account-web-library/application-credential";
import { limitApplicationRequest } from "@sharadox/account-web-library/application-request-limit";
import { verifyApplicationSecret } from "@sharadox/account-web-library/application-secret";
import type { AccessIntrospectionOptions } from "@sharadox/account-web-library/access-introspection/type";
import { oauthResponse } from "@sharadox/account-web-library/oauth-response";

const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

/**
 * Token introspection (RFC 7662) for Applications (a Route Handler's body): `token=…`, authenticated with the
 * Application's key and secret (HTTP Basic or the form; public Applications, without a secret, can't introspect).
 * An Access given to that Application answers `{ active: true, sub, client_id, iat, exp?, scope?, token_type }`
 * (`scope`: its specific Authorizations' Action keys); anything else `{ active: false }`.
 *
 * @example
 * export const POST = (request: Request) => handleAccessIntrospection(server, request, { clientAddress: ipAddress(request) });
 */
export async function handleAccessIntrospection(
  server: AccountServer,
  request: Request,
  { clientAddress, now = Date.now() }: AccessIntrospectionOptions,
): Promise<Response> {
  const limit = await limitApplicationRequest(server, { clientAddress, now });
  if (!limit.allowed)
    return oauthResponse({ error: "slow_down" }, 429, { "retry-after": String(limit.retryAfterSeconds) });
  if (!(request.headers.get("content-type") ?? "").startsWith("application/x-www-form-urlencoded"))
    return oauthResponse({ error: "invalid_request" }, 400);
  const form = new URLSearchParams(await request.text());
  const credential = readApplicationCredential(request.headers, form);
  const application =
    credential &&
    (await server.database
      .selectFrom("application")
      .select(["id", "identifier"])
      .where(identifierIs("identifier", credential.applicationIdentifier))
      .executeTakeFirst());
  if (
    !application ||
    (await verifyApplicationSecret(server.database, {
      applicationId: application.id,
      secret: credential.applicationSecret ?? "",
    })) !== "valid"
  )
    return oauthResponse({ error: "invalid_client" }, 401);
  const token = form.get("token");
  if (!token) return oauthResponse({ error: "invalid_request" }, 400);
  const access = await readAccess(server.database, { token, applicationIdentifier: application.identifier, now });
  if (!access) return oauthResponse({ active: false });
  const actions =
    access.actionIds.length === 0
      ? []
      : await server.database
          .selectFrom("action")
          .select("identifier")
          .where("id", "in", access.actionIds)
          .orderBy("identifier")
          .execute();
  return oauthResponse({
    active: true,
    sub: access.accountId,
    client_id: application.identifier,
    iat: seconds(access.createdAt),
    ...(access.expiresAt ? { exp: seconds(access.expiresAt) } : {}),
    ...(actions.length > 0 ? { scope: actions.map(({ identifier }) => identifier).join(" ") } : {}),
    token_type: "Bearer",
  });
}
