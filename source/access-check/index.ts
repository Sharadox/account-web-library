import type { Kysely } from "kysely";
import type { Access, AccessQuestion } from "@sharadox/account-web-library/access-check/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountPermissions } from "@sharadox/account-web-library/account-permission";
import { hashSessionToken } from "@sharadox/account-web-library/session-token";

const DAY = 86_400_000;
const MINUTE = 60_000;

/**
 * What an access token or API key allows in one application, now: worked out at every question, so a role taken away, a ban, or
 * a revoked grant counts at once. Anything unknown, expired or revoked is only `{ active: false }`.
 *
 * @example
 * const access = await checkAccess(database, { token, application: "platform" });
 * if (!access.active || !access.permissions.includes("platform.job.read")) return forbidden();
 */
export async function checkAccess(
  database: Kysely<AccountDatabase>,
  { token, application, resource, now = Date.now() }: AccessQuestion,
): Promise<Access> {
  const row = await database
    .selectFrom("access_token")
    .leftJoin("client_grant", "client_grant.id", "access_token.grant_id")
    .leftJoin("client", "client.id", "client_grant.client_id")
    .innerJoin("account", (join) =>
      join.on((on) =>
        on.or([
          on("account.id", "=", on.ref("access_token.account_id")),
          on("account.id", "=", on.ref("client_grant.account_id")),
        ]),
      ),
    )
    .select([
      "access_token.scope",
      "access_token.expires_at",
      "access_token.grant_id",
      "account.id as accountId",
      "account.owner_id",
      "client.id as clientId",
      "client.key as clientKey",
      "client.trusted as clientTrusted",
    ])
    .where("access_token.token_hash", "=", hashSessionToken(token))
    .where("access_token.expires_at", ">", new Date(now))
    .where("client_grant.revoked_at", "is", null)
    .executeTakeFirst();
  if (!row) return checkApiKey(database, { token, application, ...(resource ? { resource } : {}), now });
  const permissions = await accountPermissions(database, {
    accountId: row.accountId,
    application,
    ...(resource ? { resource } : {}),
    scope: row.scope,
    now,
  });
  return {
    active: true,
    accountId: row.accountId,
    ownerId: row.owner_id,
    client: row.clientId ? { id: row.clientId, key: row.clientKey!, trusted: row.clientTrusted! } : null,
    grantId: row.grant_id,
    scope: row.scope,
    permissions: [...permissions].sort(),
    expiresAt: row.expires_at,
  };
}

/** The same for an API key, remembering when it was last used (to the minute). */
async function checkApiKey(
  database: Kysely<AccountDatabase>,
  { token, application, resource, now }: AccessQuestion & { now: number },
): Promise<Access> {
  const key = await database
    .selectFrom("api_key")
    .innerJoin("account", "account.id", "api_key.account_id")
    .select([
      "api_key.id",
      "api_key.account_id",
      "api_key.scope",
      "api_key.expires_at",
      "api_key.last_used_at",
      "account.owner_id",
    ])
    .where("api_key.key_hash", "=", hashSessionToken(token))
    .where("api_key.revoked_at", "is", null)
    .where("api_key.expires_at", ">", new Date(now))
    .executeTakeFirst();
  if (!key) return { active: false };
  if (!key.last_used_at || now - key.last_used_at.getTime() >= MINUTE)
    await database
      .updateTable("api_key")
      .set({ last_used_at: new Date(now) })
      .where("id", "=", key.id)
      .execute();
  const permissions = await accountPermissions(database, {
    accountId: key.account_id,
    application,
    ...(resource ? { resource } : {}),
    scope: key.scope,
    now,
  });
  return {
    active: true,
    accountId: key.account_id,
    ownerId: key.owner_id,
    client: null,
    grantId: null,
    scope: key.scope,
    permissions: [...permissions].sort(),
    expiresAt: key.expires_at,
  };
}

/**
 * Forgets expired access tokens, and grants revoked a day ago or more, or that nothing can use anymore (with their
 * codes and refresh tokens), from the daily job. Returns how many of each went.
 *
 * @example
 * await pruneAccess(database);
 */
export async function pruneAccess(
  database: Kysely<AccountDatabase>,
  { now = Date.now() }: { now?: number } = {},
): Promise<{ tokens: number; grants: number }> {
  const tokens = await database.deleteFrom("access_token").where("expires_at", "<=", new Date(now)).executeTakeFirst();
  const grants = await database
    .deleteFrom("client_grant")
    .where("revoked_at", "<=", new Date(now - DAY))
    .executeTakeFirst();
  // Access that outlives sign-ins has no session to end it: it goes a day old, with no token left that works.
  const unusable = await database
    .deleteFrom("client_grant")
    .where("session_id", "is", null)
    .where("created_at", "<=", new Date(now - DAY))
    .where(({ and, not, exists, selectFrom }) =>
      and([
        not(
          exists(
            selectFrom("access_token")
              .select("access_token.id")
              .whereRef("access_token.grant_id", "=", "client_grant.id")
              .where("access_token.expires_at", ">", new Date(now)),
          ),
        ),
        not(
          exists(
            selectFrom("refresh_token")
              .select("refresh_token.id")
              .whereRef("refresh_token.grant_id", "=", "client_grant.id")
              .where("refresh_token.used_at", "is", null)
              .where("refresh_token.expires_at", ">", new Date(now)),
          ),
        ),
      ]),
    )
    .executeTakeFirst();
  return {
    tokens: Number(tokens.numDeletedRows),
    grants: Number(grants.numDeletedRows) + Number(unusable.numDeletedRows),
  };
}
