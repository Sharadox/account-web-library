import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";

/** How long a completed Authentication allows ways of Actions that require Authentication, in seconds. */
export const AUTHENTICATION_FRESHNESS_SECONDS = 600;

/**
 * Records that an Authentication just completed on an Access (a way of an Action asked for it), as its
 * `access_authentication` row.
 *
 * @example
 * await markAccessAuthenticated(database, { accessId: access.id });
 */
export async function markAccessAuthenticated(
  database: Kysely<AccountDatabase>,
  { accessId, now = Date.now() }: { accessId: string; now?: number },
): Promise<void> {
  await database
    .insertInto("access_authentication")
    .values({ access_id: accessId, authenticated_at: new Date(now) })
    .onConflict((conflict) => conflict.column("access_id").doUpdateSet({ authenticated_at: new Date(now) }))
    .execute();
}

/**
 * Whether an Authentication completed on this Access within the last 10 minutes.
 *
 * @example
 * if (!isRecentlyAuthenticated(access)) return askForAuthentication();
 */
export function isRecentlyAuthenticated(access: Pick<Access, "authenticatedAt">, now = Date.now()): boolean {
  return (
    access.authenticatedAt !== null && now - access.authenticatedAt.getTime() <= AUTHENTICATION_FRESHNESS_SECONDS * 1000
  );
}
