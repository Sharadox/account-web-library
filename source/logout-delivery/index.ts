import type { Kysely } from "kysely";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { LogoutDeliveryOptions } from "@sharadox/account-web-library/logout-delivery/type";
import { createSignedToken } from "@sharadox/account-web-library/signed-token";
import { currentSigningKey } from "@sharadox/account-web-library/signing-key";

const EVENT = "http://schemas.openid.net/event/backchannel-logout";
const TOKEN_SECONDS = 120;
const ATTEMPTS = 8;
const AT_ONCE = 50;
const TIMEOUT_MILLISECONDS = 5_000;
const WEEK = 7 * 86_400_000;

/**
 * Tells applications about sessions that ended (OpenID Connect back-channel logout), so they end their own: call it
 * after answering a sign-out, and from a scheduled job for the ones that failed (8 tries each). Their tokens stopped
 * working already. Returns how many were told and how many weren't.
 *
 * @example
 * after(() => deliverLogouts(server.database, { secret: server.secret, issuer }));
 */
export async function deliverLogouts(
  database: Kysely<AccountDatabase>,
  { secret, issuer, send = fetch, now = Date.now() }: LogoutDeliveryOptions,
): Promise<{ sent: number; failed: number }> {
  const waiting = await database
    .selectFrom("logout_target")
    .innerJoin("client", "client.id", "logout_target.client_id")
    .innerJoin("client_address", "client_address.client_id", "client.id")
    .select([
      "logout_target.id",
      "logout_target.account_id",
      "logout_target.session_id",
      "client.key",
      "client_address.value as address",
    ])
    .where("client_address.kind", "=", "back-channel-logout")
    .where("logout_target.ended_at", "is not", null)
    .where("logout_target.sent_at", "is", null)
    .where("logout_target.attempts", "<", ATTEMPTS)
    .orderBy("logout_target.ended_at")
    .limit(AT_ONCE)
    .execute();
  if (waiting.length === 0) return { sent: 0, failed: 0 };
  const key = await currentSigningKey(database, { secret, now });
  const seconds = Math.floor(now / 1000);
  const told = await Promise.all(
    waiting.map(async (target) => {
      const token = createSignedToken(
        {
          iss: issuer,
          aud: target.key,
          sub: target.account_id,
          sid: target.session_id,
          iat: seconds,
          exp: seconds + TOKEN_SECONDS,
          jti: uuidVersion7({ now }),
          events: { [EVENT]: {} },
        },
        { ...key, type: "logout+jwt" },
      );
      const ok = await send(target.address, {
        method: "POST",
        body: new URLSearchParams({ logout_token: token }),
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
      }).then(
        (response) => response.ok,
        () => false,
      );
      await database
        .updateTable("logout_target")
        .set((update) => ({
          attempts: update("attempts", "+", 1),
          ...(ok ? { sent_at: new Date(now) } : {}),
        }))
        .where("id", "=", target.id)
        .execute();
      return ok;
    }),
  );
  const sent = told.filter(Boolean).length;
  return { sent, failed: told.length - sent };
}

/**
 * Forgets the messages sent, and those a week old that never could be, from the daily job. Returns how many went.
 *
 * @example
 * await pruneLogoutTargets(database);
 */
export async function pruneLogoutTargets(
  database: Kysely<AccountDatabase>,
  { now = Date.now() }: { now?: number } = {},
): Promise<number> {
  const result = await database
    .deleteFrom("logout_target")
    .where((where) => where.or([where("sent_at", "is not", null), where("ended_at", "<", new Date(now - WEEK))]))
    .executeTakeFirst();
  return Number(result.numDeletedRows);
}
