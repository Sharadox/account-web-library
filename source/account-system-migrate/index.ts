import { sql, type Kysely } from "kysely";
import { migrateProtection } from "@sharadox/protection-web-library/protection-migrate";
import { migrateAccount, requireFieldKeyring } from "@sharadox/account-web-library/account-migration";
import type { AccountMigrateOptions } from "@sharadox/account-web-library/account-migration/type";
import { findAccountSystemSchema } from "@sharadox/account-web-library/account-system-schema";

/**
 * Brings the account system's tables up to date: the protection migrations, then the account ones (each forward
 * only, in one transaction behind a lock, refusing an edited or removed migration). Run it as a deploy step, before
 * the new code serves anyone (a failed migration fails the deploy); the server itself never migrates. It runs on one
 * connection, looking first in the schema that holds the migration records now (`account`; `index` before 0016;
 * `public` in a new database), so it works from the site's own connections (`createDatabase`'s `schema: "account"`),
 * and leaves that connection looking in `account` (or, when a migration fails, where it looked before). Returns what it applied, each as
 * `<library>/<migration>` (`account/0011-ban-exception-add`). It needs the server's field keyring
 * (`readFieldKeyring()`, from `FIELD_ENCRYPTION_KEYS` and `FIELD_INDEX_KEY`): `0020-field-encryption` encrypts the
 * personal columns with it, and without one it refuses at once, before touching anything.
 *
 * @example
 * const applied = await migrateAccountSystem(database, { keyring: readFieldKeyring() }); // [] when up to date
 */
export async function migrateAccountSystem<Schema>(
  database: Kysely<Schema>,
  options: AccountMigrateOptions,
): Promise<string[]> {
  const keyring = requireFieldKeyring(options, "migrateAccountSystem");
  return database.connection().execute(async (connection) => {
    const { rows } = await sql<{ path: string }>`select current_setting('search_path') as path`.execute(connection);
    await sql`select set_config('search_path', ${await findAccountSystemSchema(connection)}, false)`.execute(
      connection,
    );
    try {
      const protection = await migrateProtection(connection);
      const account = await migrateAccount(connection, { keyring });
      return [...protection.map((name) => `protection/${name}`), ...account.map((name) => `account/${name}`)];
    } catch (error) {
      await sql`select set_config('search_path', ${rows[0]!.path}, false)`.execute(connection);
      throw error;
    }
  });
}
