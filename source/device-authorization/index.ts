import { createHmac, randomInt } from "node:crypto";
import type { Kysely } from "kysely";
import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountTables } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { recordAuditEvent } from "@sharadox/account-web-library/audit-event";
import type {
  DeviceAuthorizationFound,
  DeviceAuthorizationStart,
  DeviceAuthorizationStarted,
  DeviceDecision,
  DeviceExchange,
  DeviceRefusal,
} from "@sharadox/account-web-library/device-authorization/type";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";
import { createSessionToken, hashSessionToken } from "@sharadox/account-web-library/session-token";
import { issueTokens } from "@sharadox/account-web-library/token-grant";

const CODE_SECONDS = 600;
const INTERVAL_SECONDS = 5;
const DAY = 86_400_000;
/** No vowels (no words) and nothing that looks like something else. */
const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
const LENGTH = 8;
/** Typed codes per account: 10, then one a minute. */
const TYPED = { capacity: 10, refillPerSecond: 1 / 60 };

/** A short code can be guessed from a plain hash, so it is keyed with a secret that isn't in the database. */
const hashUserCode = (server: AccountServer, userCode: string) =>
  createHmac("sha256", deriveSecret(server.secret, "device-code"))
    .update(userCode.toUpperCase().replace(/[^A-Z]/g, ""))
    .digest("base64url");

/**
 * Starts a program's request to act for a person, approved on another screen (device authorization, RFC 8628): the
 * program shows the short code, the person types it on the account site, and meanwhile the program keeps asking with
 * `exchangeDeviceCode`.
 *
 * @example
 * const { deviceCode, userCode } = await startDeviceAuthorization(server, { clientId, scope, address, userAgent });
 */
export async function startDeviceAuthorization(
  server: AccountServer,
  { clientId, scope, address, userAgent, now = Date.now() }: DeviceAuthorizationStart,
): Promise<DeviceAuthorizationStarted> {
  const device = createSessionToken();
  const letters = Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  await accountTables(server)
    .insertInto("device_code")
    .values({
      id: uuidVersion7({ now }),
      client_id: clientId,
      device_code_hash: device.hash,
      user_code_hash: hashUserCode(server, letters),
      scope,
      address: address?.slice(0, 100) ?? null,
      user_agent: userAgent?.slice(0, 500) ?? null,
      created_at: new Date(now),
      expires_at: new Date(now + CODE_SECONDS * 1000),
    })
    .execute();
  return {
    deviceCode: device.token,
    userCode: `${letters.slice(0, LENGTH / 2)}-${letters.slice(LENGTH / 2)}`,
    expiresInSeconds: CODE_SECONDS,
    intervalSeconds: INTERVAL_SECONDS,
  };
}

/** Slows down guessing codes; undefined when allowed. */
async function tooMany(server: AccountServer, accountId: string, now: number): Promise<DeviceRefusal | undefined> {
  const rate = await limitRate(server.database, [{ key: `device-code:${accountId}`, rule: TYPED }], {
    secret: deriveSecret(server.secret, "rate-limit"),
    now,
  });
  return rate.allowed ? undefined : { reason: "rate-limit", retryAfterSeconds: rate.retryAfterSeconds };
}

/** A request still waiting for the person, by its short code. */
const waiting = (server: AccountServer, database: Kysely<AccountDatabase>, userCode: string, now: number) =>
  database
    .selectFrom("device_code")
    .innerJoin("client", "client.id", "device_code.client_id")
    .select([
      "device_code.id",
      "device_code.client_id",
      "device_code.scope",
      "device_code.address",
      "device_code.user_agent",
      "client.name",
      "client.trusted",
    ])
    .where("device_code.user_code_hash", "=", hashUserCode(server, userCode))
    .where("device_code.decision", "is", null)
    .where("device_code.expires_at", ">", new Date(now));

/**
 * What a typed code asks for, to show the person before they decide.
 *
 * @example
 * const asked = await findDeviceAuthorization(server, { accountId, userCode });
 */
export async function findDeviceAuthorization(
  server: AccountServer,
  { accountId, userCode, now = Date.now() }: { accountId: string; userCode: string; now?: number },
): Promise<DeviceAuthorizationFound> {
  const limited = await tooMany(server, accountId, now);
  if (limited) return { found: false, ...limited };
  const row = await waiting(server, accountTables(server), userCode, now).executeTakeFirst();
  if (!row) return { found: false, reason: "unknown" };
  return {
    found: true,
    client: { name: row.name, trusted: row.trusted },
    scope: row.scope,
    address: row.address,
    userAgent: row.user_agent,
  };
}

/**
 * The person allows or refuses, once.
 *
 * @example
 * await decideDeviceAuthorization(server, { accountId, userCode, approved: true });
 */
export async function decideDeviceAuthorization(
  server: AccountServer,
  {
    accountId,
    userCode,
    approved,
    now = Date.now(),
  }: { accountId: string; userCode: string; approved: boolean; now?: number },
): Promise<DeviceDecision> {
  const limited = await tooMany(server, accountId, now);
  if (limited) return { decided: false, ...limited };
  return accountTables(server)
    .transaction()
    .execute(async (transaction) => {
      const row = await waiting(server, transaction, userCode, now).forUpdate("device_code").executeTakeFirst();
      if (!row) return { decided: false, reason: "unknown" };
      let grantId: string | null = null;
      if (approved) {
        grantId = uuidVersion7({ now });
        await transaction
          .insertInto("client_grant")
          .values({
            id: grantId,
            client_id: row.client_id,
            account_id: accountId,
            session_id: null,
            scope: row.scope,
            signed_in_at: null,
            created_at: new Date(now),
          })
          .execute();
        await recordAuditEvent(transaction, { accountId, action: "grant.approved", detail: { grantId }, now });
      }
      await transaction
        .updateTable("device_code")
        .set({ decision: approved ? "approved" : "denied", grant_id: grantId })
        .where("id", "=", row.id)
        .execute();
      return { decided: true };
    });
}

/**
 * The program asking whether the person decided: its tokens, once, or why not yet.
 *
 * @example
 * const result = await exchangeDeviceCode(database, { clientId, deviceCode });
 */
export async function exchangeDeviceCode(
  database: Kysely<AccountDatabase>,
  { clientId, deviceCode, now = Date.now() }: { clientId: string; deviceCode: string; now?: number },
): Promise<DeviceExchange> {
  return database.transaction().execute(async (transaction) => {
    const row = await transaction
      .selectFrom("device_code")
      .select(["id", "grant_id", "decision", "expires_at", "last_polled_at", "used_at"])
      .where("device_code_hash", "=", hashSessionToken(deviceCode))
      .where("client_id", "=", clientId)
      .forUpdate()
      .executeTakeFirst();
    if (!row || row.used_at) return { granted: false, error: "invalid_grant" };
    if (row.expires_at.getTime() <= now) return { granted: false, error: "expired_token" };
    const tooSoon = row.last_polled_at !== null && now - row.last_polled_at.getTime() < INTERVAL_SECONDS * 1000;
    const at = new Date(now);
    await transaction.updateTable("device_code").set({ last_polled_at: at }).where("id", "=", row.id).execute();
    if (tooSoon) return { granted: false, error: "slow_down" };
    if (row.decision === null) return { granted: false, error: "authorization_pending" };
    const grant = row.grant_id
      ? await transaction
          .selectFrom("client_grant")
          .select(["id", "account_id", "scope"])
          .where("id", "=", row.grant_id)
          .where("revoked_at", "is", null)
          .executeTakeFirst()
      : undefined;
    if (!grant) return { granted: false, error: "access_denied" };
    await transaction.updateTable("device_code").set({ used_at: at }).where("id", "=", row.id).execute();
    return {
      granted: true,
      grantId: grant.id,
      accountId: grant.account_id,
      sessionId: null,
      signedInAt: null,
      nonce: null,
      scope: grant.scope,
      ...(await issueTokens(transaction, { grantId: grant.id, sessionId: null, scope: grant.scope, now })),
    };
  });
}

/**
 * Forgets codes a day after they expired, from the daily job. Returns how many went.
 *
 * @example
 * await pruneDeviceCodes(database);
 */
export async function pruneDeviceCodes(
  database: Kysely<AccountDatabase>,
  { now = Date.now() }: { now?: number } = {},
): Promise<number> {
  const result = await database
    .deleteFrom("device_code")
    .where("expires_at", "<", new Date(now - DAY))
    .executeTakeFirst();
  return Number(result.numDeletedRows);
}
