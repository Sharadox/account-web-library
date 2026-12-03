import type { Kysely } from "kysely";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { recordAuditEvent } from "@sharadox/account-web-library/audit-event";
import { verifiesChallenge } from "@sharadox/account-web-library/code-challenge";
import { createSessionToken, hashSessionToken } from "@sharadox/account-web-library/session-token";
import type {
  CodeExchange,
  GrantedTokens,
  TokenGrantResult,
  TokenRefresh,
} from "@sharadox/account-web-library/token-grant/type";

/** How long an access token lasts. */
export const ACCESS_TOKEN_SECONDS = 600;
/** How long a refresh token waits to be used. */
const REFRESH_TOKEN_SECONDS = 30 * 86_400;

const REFUSED = { granted: false, error: "invalid_grant" } as const;

/**
 * Revokes one grant: its tokens stop working at once. Records why.
 *
 * @example
 * await revokeClientGrant(database, { grantId, accountId, reason: "owner" });
 */
export async function revokeClientGrant(
  database: Kysely<AccountDatabase>,
  {
    grantId,
    accountId,
    reason,
    now = Date.now(),
  }: { grantId: string; accountId: string; reason: string; now?: number },
): Promise<void> {
  await database
    .updateTable("client_grant")
    .set({ revoked_at: new Date(now) })
    .where("id", "=", grantId)
    .execute();
  await database.deleteFrom("access_token").where("grant_id", "=", grantId).execute();
  await recordAuditEvent(database, { accountId, action: "grant.revoked", detail: { grantId, reason }, now });
}

/**
 * A grant's new access token, marking it as used now, and a refresh token when its access may be renewed: while the
 * sign-in it came from lasts, or when the person allowed keeping it (`offline_access`).
 *
 * @example
 * const tokens = await issueTokens(transaction, { grantId, sessionId: null, scope, now });
 */
export async function issueTokens(
  transaction: Kysely<AccountDatabase>,
  { grantId, sessionId, scope, now }: { grantId: string; sessionId: string | null; scope: string[]; now: number },
): Promise<Pick<GrantedTokens, "accessToken" | "refreshToken" | "expiresInSeconds">> {
  const access = createSessionToken();
  const refresh = sessionId !== null || scope.includes("offline_access") ? createSessionToken() : undefined;
  const at = new Date(now);
  await transaction
    .insertInto("access_token")
    .values({
      id: uuidVersion7({ now }),
      grant_id: grantId,
      token_hash: access.hash,
      scope,
      created_at: at,
      expires_at: new Date(now + ACCESS_TOKEN_SECONDS * 1000),
    })
    .execute();
  if (refresh)
    await transaction
      .insertInto("refresh_token")
      .values({
        id: uuidVersion7({ now }),
        grant_id: grantId,
        token_hash: refresh.hash,
        created_at: at,
        expires_at: new Date(now + REFRESH_TOKEN_SECONDS * 1000),
      })
      .execute();
  await transaction.updateTable("client_grant").set({ last_used_at: at }).where("id", "=", grantId).execute();
  return { accessToken: access.token, refreshToken: refresh?.token ?? null, expiresInSeconds: ACCESS_TOKEN_SECONDS };
}

/** Remembers a client to tell when the session ends, if it has an address for that. */
async function rememberLogout(
  transaction: Kysely<AccountDatabase>,
  { clientId, accountId, sessionId, now }: { clientId: string; accountId: string; sessionId: string; now: number },
): Promise<void> {
  const listens = await transaction
    .selectFrom("client_address")
    .select("id")
    .where("client_id", "=", clientId)
    .where("kind", "=", "back-channel-logout")
    .executeTakeFirst();
  if (!listens) return;
  await transaction
    .insertInto("logout_target")
    .values({
      id: uuidVersion7({ now }),
      client_id: clientId,
      account_id: accountId,
      session_id: sessionId,
      created_at: new Date(now),
    })
    .onConflict((conflict) => conflict.columns(["client_id", "session_id"]).doNothing())
    .execute();
}

/**
 * Exchanges an authorization code for tokens, once: the client, its address and its PKCE verifier must be the ones
 * that asked. A code used again means it was stolen, so what its first use gave is revoked.
 *
 * @example
 * const result = await exchangeAuthorizationCode(database, { clientId, code, redirectAddress, codeVerifier });
 */
export async function exchangeAuthorizationCode(
  database: Kysely<AccountDatabase>,
  { clientId, code, redirectAddress, codeVerifier, now = Date.now() }: CodeExchange,
): Promise<TokenGrantResult> {
  return database.transaction().execute(async (transaction) => {
    const row = await transaction
      .selectFrom("authorization_code")
      .innerJoin("client_grant", "client_grant.id", "authorization_code.grant_id")
      .select([
        "authorization_code.id",
        "authorization_code.nonce",
        "authorization_code.used_at",
        "authorization_code.expires_at",
        "authorization_code.redirect_address",
        "authorization_code.code_challenge",
        "client_grant.id as grantId",
        "client_grant.account_id",
        "client_grant.session_id",
        "client_grant.signed_in_at",
        "client_grant.scope",
        "client_grant.revoked_at",
      ])
      .where("authorization_code.code_hash", "=", hashSessionToken(code))
      .where("client_grant.client_id", "=", clientId)
      .forUpdate()
      .executeTakeFirst();
    if (!row || row.revoked_at) return REFUSED;
    if (row.used_at) {
      await revokeClientGrant(transaction, {
        grantId: row.grantId,
        accountId: row.account_id,
        reason: "code-reused",
        now,
      });
      return REFUSED;
    }
    if (
      row.expires_at.getTime() <= now ||
      row.redirect_address !== redirectAddress ||
      !verifiesChallenge(codeVerifier, row.code_challenge)
    )
      return REFUSED;
    await transaction
      .updateTable("authorization_code")
      .set({ used_at: new Date(now) })
      .where("id", "=", row.id)
      .execute();
    if (row.session_id)
      await rememberLogout(transaction, {
        clientId,
        accountId: row.account_id,
        sessionId: row.session_id,
        now,
      });
    return {
      granted: true,
      grantId: row.grantId,
      accountId: row.account_id,
      sessionId: row.session_id,
      signedInAt: row.signed_in_at,
      nonce: row.nonce,
      scope: row.scope,
      ...(await issueTokens(transaction, { grantId: row.grantId, sessionId: row.session_id, scope: row.scope, now })),
    };
  });
}

/**
 * Exchanges a refresh token for new tokens; each works once. One used again means it was stolen, so the whole chain
 * is revoked and the person signs in again.
 *
 * @example
 * const result = await refreshTokens(database, { clientId, refreshToken });
 */
export async function refreshTokens(
  database: Kysely<AccountDatabase>,
  { clientId, refreshToken, now = Date.now() }: TokenRefresh,
): Promise<TokenGrantResult> {
  return database.transaction().execute(async (transaction) => {
    const row = await transaction
      .selectFrom("refresh_token")
      .innerJoin("client_grant", "client_grant.id", "refresh_token.grant_id")
      .select([
        "refresh_token.id",
        "refresh_token.used_at",
        "refresh_token.expires_at",
        "client_grant.id as grantId",
        "client_grant.account_id",
        "client_grant.session_id",
        "client_grant.signed_in_at",
        "client_grant.scope",
        "client_grant.revoked_at",
      ])
      .where("refresh_token.token_hash", "=", hashSessionToken(refreshToken))
      .where("client_grant.client_id", "=", clientId)
      .forUpdate()
      .executeTakeFirst();
    if (!row || row.revoked_at) return REFUSED;
    if (row.used_at) {
      await revokeClientGrant(transaction, {
        grantId: row.grantId,
        accountId: row.account_id,
        reason: "refresh-token-reused",
        now,
      });
      return REFUSED;
    }
    if (row.expires_at.getTime() <= now) return REFUSED;
    await transaction
      .updateTable("refresh_token")
      .set({ used_at: new Date(now) })
      .where("id", "=", row.id)
      .execute();
    return {
      granted: true,
      grantId: row.grantId,
      accountId: row.account_id,
      sessionId: row.session_id,
      signedInAt: row.signed_in_at,
      nonce: null,
      scope: row.scope,
      ...(await issueTokens(transaction, { grantId: row.grantId, sessionId: row.session_id, scope: row.scope, now })),
    };
  });
}
