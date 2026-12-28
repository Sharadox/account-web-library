import { recordActivity } from "@sharadox/account-web-library/account-activity";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import type { Kysely } from "kysely";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountTables } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { createAccessToken, hashAccessToken } from "@sharadox/account-web-library/access-token";
import { verifyApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { limitApplicationRequest } from "@sharadox/account-web-library/application-request-limit";
import type {
  AuthorizationCodeExchange,
  AuthorizationCodeExchangeResult,
  AuthorizationCodeIssue,
  AuthorizationCodeRequest,
} from "@sharadox/account-web-library/authorization-code/type";
import { verifiesChallenge } from "@sharadox/account-web-library/code-challenge";
import { isRegisteredReturnAddress } from "@sharadox/account-web-library/application-address";

/** How long an authorization code works, in seconds. */
export const AUTHORIZATION_CODE_LIFETIME_SECONDS = 60;

/** A PKCE S256 challenge: 32 bytes in base64url. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Issues an authorization code for Sign In with… an Application: only to one of its registered return addresses
 * (exact match, or off production, when `environment` says so, a feature branch's deployment one of its branch
 * patterns stands for: `isRegisteredReturnAddress`), bound to a PKCE S256 challenge, random (only its hash is stored), single use, for 60 seconds. The
 * account joins the Application's Index Role if it hadn't.
 *
 * @example
 * const result = await issueAuthorizationCode(database, { accountId, applicationIdentifier, returnAddress, codeChallenge, codeChallengeMethod });
 * if (result.issued) redirect(`${returnAddress}?code=${result.code}&state=${state}`);
 */
export async function issueAuthorizationCode(
  database: Kysely<AccountDatabase>,
  {
    accountId,
    applicationIdentifier,
    returnAddress,
    codeChallenge,
    codeChallengeMethod,
    environment,
    now = Date.now(),
  }: AuthorizationCodeRequest,
): Promise<AuthorizationCodeIssue> {
  const application = await database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", applicationIdentifier))
    .executeTakeFirst();
  if (!application) return { issued: false, reason: "application" };
  const registered = await isRegisteredReturnAddress(database, {
    applicationId: application.id,
    returnAddress,
    ...(environment ? { environment } : {}),
  });
  if (!registered) return { issued: false, reason: "address" };
  if (codeChallengeMethod !== "S256" || !CHALLENGE.test(codeChallenge)) return { issued: false, reason: "challenge" };
  const { token: code, hash } = createAccessToken();
  const expiresAt = new Date(now + AUTHORIZATION_CODE_LIFETIME_SECONDS * 1000);
  await inTransaction(database, async (transaction) => {
    await transaction
      .insertInto("authorization_code")
      .values({
        application_id: application.id,
        account_id: accountId,
        code_hash: hash,
        code_challenge: codeChallenge,
        expires_at: expiresAt,
      })
      .execute();
    const role = await transaction
      .selectFrom("role_index")
      .select("role_id as id")
      .where("application_id", "=", application.id)
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("account_role")
      .values({ account_id: accountId, role_id: role.id })
      .onConflict((conflict) => conflict.columns(["account_id", "role_id"]).doNothing())
      .execute();
  });
  return { issued: true, code, expiresAt };
}

/**
 * Exchanges an authorization code for an Access given to the Application (opaque: the Application reads it back
 * through introspection). In order: the rate limit per address group; the Application, and its secret when it has
 * one; the code, spent at once whatever happens next (single use), refused once expired or for a wrong PKCE
 * verifier. A Sign In with an Application is activity (`recordActivity`). The Access works only for that Application and never expires (the account deletes it in Account Settings, or the
 * Application signs out).
 *
 * @example
 * const result = await exchangeAuthorizationCode(server, { applicationIdentifier, code, codeVerifier, clientAddress });
 */
export async function exchangeAuthorizationCode(
  server: Pick<AccountServer, "database" | "secret" | "limits">,
  {
    applicationIdentifier,
    code,
    codeVerifier,
    applicationSecret,
    clientAddress,
    now = Date.now(),
  }: AuthorizationCodeExchange,
): Promise<AuthorizationCodeExchangeResult> {
  const limit = await limitApplicationRequest(server, { clientAddress, now });
  if (!limit.allowed) return { exchanged: false, reason: "rate-limit", retryAfterSeconds: limit.retryAfterSeconds };
  const application = await server.database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", applicationIdentifier))
    .executeTakeFirst();
  if (!application) return { exchanged: false, reason: "application" };
  const secret = await verifyApplicationSecret(server.database, {
    applicationId: application.id,
    secret: applicationSecret ?? "",
  });
  if (secret === "invalid") return { exchanged: false, reason: "secret" };
  return inTransaction(accountTables(server), async (transaction): Promise<AuthorizationCodeExchangeResult> => {
    const stored = await transaction
      .deleteFrom("authorization_code")
      .where("code_hash", "=", hashAccessToken(code))
      .where("application_id", "=", application.id)
      .returning(["account_id", "code_challenge", "expires_at"])
      .executeTakeFirst();
    if (!stored || stored.expires_at.getTime() <= now || !verifiesChallenge(codeVerifier, stored.code_challenge))
      return { exchanged: false, reason: "code" };
    // A person signing in with this Application: a human Access, like any Sign In.
    const access = await createAccess(transaction, {
      type: "human",
      accountId: stored.account_id,
      applicationId: application.id,
      now,
    });
    await recordActivity(transaction, { accountId: stored.account_id, now });
    return { exchanged: true, token: access.token, accessId: access.accessId };
  });
}
