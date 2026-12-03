import type { Kysely } from "kysely";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { checkAccountName } from "@sharadox/account-web-library/account-name";
import { accountPermissions } from "@sharadox/account-web-library/account-permission";
import type { ApiKeyRequest, ApiKeyResult, ApiKeyView } from "@sharadox/account-web-library/api-key/type";
import { recordAuditEvent } from "@sharadox/account-web-library/audit-event";
import { createSessionToken, hashSessionToken } from "@sharadox/account-web-library/session-token";

const DAY = 86_400_000;
const LONGEST_DAYS = 90;
const MOST_KEYS = 20;
const KEPT_DAYS = 30;

/**
 * Makes a key for a program: shown once, stored as a hash, with a scope of its own and at most 90 days. It never gets
 * more than its account holds, now and at every use. Ask for a fresh code first (step-up).
 *
 * @example
 * const result = await createApiKey(database, { accountId, name, scope, days: 30, prefix: "lpd_key_" });
 */
export async function createApiKey(
  database: Kysely<AccountDatabase>,
  { accountId, name, scope, days, prefix, now = Date.now() }: ApiKeyRequest,
): Promise<ApiKeyResult> {
  const named = checkAccountName(name);
  if (!named.valid) return { created: false, reason: "name-invalid" };
  const wanted = [...new Set(scope)];
  if (wanted.length === 0) return { created: false, reason: "scope" };
  if (!Number.isInteger(days) || days < 1 || days > LONGEST_DAYS) return { created: false, reason: "days" };
  for (const application of new Set(wanted.map((permission) => permission.split(".")[0]!))) {
    const held = await accountPermissions(database, { accountId, application, now });
    const own = wanted.filter((permission) => permission.startsWith(`${application}.`) || permission === application);
    if (own.some((permission) => !held.has(permission))) return { created: false, reason: "escalation" };
  }
  const key = `${prefix}${createSessionToken().token}`;
  const keyId = uuidVersion7({ now });
  const expiresAt = new Date(now + days * DAY);
  return database.transaction().execute(async (transaction) => {
    // Held, so two made at once are counted one after the other.
    const account = await transaction
      .selectFrom("account")
      .select("id")
      .where("id", "=", accountId)
      .forUpdate()
      .executeTakeFirst();
    if (!account) return { created: false, reason: "no-account" };
    if ((await listApiKeys(transaction, { accountId, now })).length >= MOST_KEYS)
      return { created: false, reason: "too-many" };
    await transaction
      .insertInto("api_key")
      .values({
        id: keyId,
        account_id: accountId,
        name: named.name,
        key_hash: hashSessionToken(key),
        scope: wanted,
        created_at: new Date(now),
        expires_at: expiresAt,
      })
      .execute();
    await recordAuditEvent(transaction, { accountId, action: "api-key.created", detail: { keyId }, now });
    return { created: true, keyId, key, expiresAt };
  });
}

/**
 * An account's working keys, newest first.
 *
 * @example
 * const keys = await listApiKeys(database, { accountId });
 */
export async function listApiKeys(
  database: Kysely<AccountDatabase>,
  { accountId, now = Date.now() }: { accountId: string; now?: number },
): Promise<ApiKeyView[]> {
  const rows = await database
    .selectFrom("api_key")
    .select(["id", "name", "scope", "created_at", "expires_at", "last_used_at"])
    .where("account_id", "=", accountId)
    .where("revoked_at", "is", null)
    .where("expires_at", ">", new Date(now))
    .orderBy("id", "desc")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    scope: row.scope,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastUsedAt: row.last_used_at,
  }));
}

/**
 * Revokes one of the account's keys: it stops working at once.
 *
 * @example
 * await revokeApiKey(database, { accountId, keyId });
 */
export async function revokeApiKey(
  database: Kysely<AccountDatabase>,
  { accountId, keyId, now = Date.now() }: { accountId: string; keyId: string; now?: number },
): Promise<{ revoked: boolean }> {
  return database.transaction().execute(async (transaction) => {
    const result = await transaction
      .updateTable("api_key")
      .set({ revoked_at: new Date(now) })
      .where("id", "=", keyId)
      .where("account_id", "=", accountId)
      .where("revoked_at", "is", null)
      .executeTakeFirst();
    if (result.numUpdatedRows === 0n) return { revoked: false };
    await recordAuditEvent(transaction, { accountId, action: "api-key.revoked", detail: { keyId }, now });
    return { revoked: true };
  });
}

/**
 * Forgets keys a month after they expired or were revoked, from the daily job. Returns how many went.
 *
 * @example
 * await pruneApiKeys(database);
 */
export async function pruneApiKeys(
  database: Kysely<AccountDatabase>,
  { now = Date.now() }: { now?: number } = {},
): Promise<number> {
  const before = new Date(now - KEPT_DAYS * DAY);
  const result = await database
    .deleteFrom("api_key")
    .where((where) => where.or([where("expires_at", "<", before), where("revoked_at", "<", before)]))
    .executeTakeFirst();
  return Number(result.numDeletedRows);
}
