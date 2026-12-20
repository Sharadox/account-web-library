import { sql, type Kysely } from "kysely";
import { migrateProtection } from "@sharadox/protection-web-library/protection-migrate";
import { migrateAccount } from "@sharadox/account-web-library/account-migration";
import { findAccountSystemSchema } from "@sharadox/account-web-library/account-system-schema";

/**
 * Brings the account system's tables up to date: the protection migrations, then the account ones (each forward
 * only, in one transaction behind a lock, refusing an edited or removed migration). Run it as a deploy step, before
 * the new code serves anyone (a failed migration fails the deploy); the server itself never migrates. It runs on one
 * connection, looking first in the schema that holds the migration records now (`account`; `index` before 0016;
 * `public` in a new database), so it works from the site's own connections (`createDatabase`'s `schema: "account"`),
 * and leaves that connection looking in `account` (or, when a migration fails, where it looked before). Returns what it applied, each as
 * `<library>/<migration>` (`account/0011-ban-exception-add`).
 *
 * @example
 * const applied = await migrateAccountSystem(database); // ["account/0016-…"], or [] when up to date
 */
export function migrateAccountSystem<Schema>(database: Kysely<Schema>): Promise<string[]> {
  return database.connection().execute(async (connection) => {
    const { rows } = await sql<{ path: string }>`select current_setting('search_path') as path`.execute(connection);
    await sql`select set_config('search_path', ${await findAccountSystemSchema(connection)}, false)`.execute(
      connection,
    );
    try {
      const protection = await migrateProtection(connection);
      const account = await migrateAccount(connection);
      return [...protection.map((name) => `protection/${name}`), ...account.map((name) => `account/${name}`)];
    } catch (error) {
      await sql`select set_config('search_path', ${rows[0]!.path}, false)`.execute(connection);
      throw error;
    }
  });
}
