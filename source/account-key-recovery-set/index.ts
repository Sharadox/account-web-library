import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { readCurrentAccountKey } from "@sharadox/account-web-library/account-key-read";
import { SEALED_SHAPE } from "@sharadox/account-web-library/encrypted-value-shape";

/**
 * Keeps the account key wrapped by a new recovery phrase (made in the browser), on the current generation: the old
 * phrase stops working at once. Refused before encryption is set up (`key`) or for a value without its shape.
 *
 * @example
 * await setAccountKeyRecovery(database, { accountId, wrappedKey });
 */
export async function setAccountKeyRecovery(
  database: Kysely<AccountDatabase>,
  { accountId, wrappedKey, now = Date.now() }: { accountId: string; wrappedKey: string; now?: number },
): Promise<{ set: true } | { set: false; reason: "invalid" | "key" }> {
  if (!SEALED_SHAPE.safeParse(wrappedKey).success) return { set: false, reason: "invalid" };
  const current = await readCurrentAccountKey(database, { accountId });
  if (!current) return { set: false, reason: "key" };
  await database
    .insertInto("account_key_recovery_wrap")
    .values({ account_key_id: current.id, wrapped_key: wrappedKey, created_at: new Date(now) })
    .onConflict((conflict) => conflict.column("account_key_id").doUpdateSet({ wrapped_key: wrappedKey }))
    .execute();
  return { set: true };
}
