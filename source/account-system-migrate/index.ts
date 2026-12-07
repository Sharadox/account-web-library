import type { Kysely } from "kysely";
import { migrateProtection } from "@sharadox/protection-web-library/protection-migrate";
import { migrateAccount } from "@sharadox/account-web-library/account-migration";

/**
 * Brings the account system's tables up to date: the protection migrations, then the account ones (each forward
 * only, in one transaction behind a lock, refusing an edited or removed migration). Run it as a deploy step, before
 * the new code serves anyone (a failed migration fails the deploy); the server itself never migrates. Returns what it
 * applied, each as `<library>/<migration>` (`account/0011-ban-exception-add`).
 *
 * @example
 * const applied = await migrateAccountSystem(database); // ["account/0011-…"], or [] when up to date
 */
export async function migrateAccountSystem<Schema>(database: Kysely<Schema>): Promise<string[]> {
  const protection = await migrateProtection(database);
  const account = await migrateAccount(database);
  return [...protection.map((name) => `protection/${name}`), ...account.map((name) => `account/${name}`)];
}
