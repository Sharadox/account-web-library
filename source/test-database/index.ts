import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { migrateAccountSystem } from "@sharadox/account-web-library/account-system-migrate";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/**
 * The field keyring of every test database and test server: `field-encryption-web-library`'s fixed, public test
 * keys. Never for real data.
 *
 * @example
 * await readAccount(memory.database, { keyring: TEST_FIELD_KEYRING, accountId });
 */
export const TEST_FIELD_KEYRING: FieldKeyring = createTestFieldKeyring();

/**
 * A migrated account server database (account and protection tables) in memory, for this library's tests (and
 * applications' own): Postgres 18 through PGlite, so every constraint and trigger runs as in production. Its personal
 * columns are encrypted with `TEST_FIELD_KEYRING`.
 *
 * @example
 * const memory = await createTestAccountDatabase();
 * // … test …
 * await memory.close();
 */
export async function createTestAccountDatabase(): Promise<MemoryDatabase<AccountServerDatabase>> {
  const memory = await createMemoryDatabase<AccountServerDatabase>();
  await migrateAccountSystem(memory.database, { keyring: TEST_FIELD_KEYRING });
  return memory;
}
