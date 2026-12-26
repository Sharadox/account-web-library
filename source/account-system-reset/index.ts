import { sql } from "kysely";
import { ACCOUNT_SCHEMA } from "@sharadox/account-web-library/account-system-schema";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AccountSystemReset } from "@sharadox/account-web-library/account-system-reset/type";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { removeFiles } from "@sharadox/account-web-library/file-delete";
import { fileAreaPrefix } from "@sharadox/account-web-library/file-key";
import { ACCOUNT_FILE_AREA } from "@sharadox/account-web-library/file-type";

/**
 * The tables a reset keeps: the migrations' own records and the defaults they write (the Communication types and the
 * one Required, the languages). A test checks that a database just migrated holds rows in these alone.
 */
export const KEPT_TABLES: readonly string[] = [
  "account_migration",
  "protection_migration",
  "communication",
  "communication_application",
  "communication_contact",
  "required_communication",
  "language",
  // The billing protection's counts (emails sent today) stay: a reset never opens the way past the spending caps.
  "spending_cap_usage",
];

/** The tables of the account system's schema (`account`) to empty, each after every table whose rows would stop it (a `RESTRICT` key). */
async function emptyingOrder(database: AccountServer["database"]): Promise<string[]> {
  const kept = new Set(KEPT_TABLES);
  const tables = await sql<{ name: string }>`
    select tablename as name from pg_tables where schemaname = ${ACCOUNT_SCHEMA} order by tablename`.execute(database);
  const keys = await sql<{ child: string; parent: string }>`
    select child.relname as child, parent.relname as parent
    from pg_constraint key
    join pg_class child on child.oid = key.conrelid
    join pg_class parent on parent.oid = key.confrelid
    join pg_namespace schema on schema.oid = child.relnamespace
    where key.contype = 'f' and schema.nspname = ${ACCOUNT_SCHEMA} and key.confdeltype in ('r', 'a')
      and key.conrelid <> key.confrelid`.execute(database);
  let left = tables.rows.map(({ name }) => name).filter((name) => !kept.has(name));
  const order: string[] = [];
  while (left.length > 0) {
    // A table goes once no table left points to it with a key that stops its rows' deletion.
    const free = left.filter((name) => !keys.rows.some(({ child, parent }) => parent === name && left.includes(child)));
    order.push(...free);
    left = left.filter((name) => !free.includes(name));
  }
  return order;
}

/**
 * Empties the account system of a development database, for testers to start again from the seed: first every
 * file's object, confirmed gone (`removeFiles`), and any object left under the server's branch's account area (`<branch>/account/`); then, in one
 * transaction, every row of every table in the account system's schema (`account`) but the migrations' records and defaults
 * (`KEPT_TABLES`): accounts, Accesses, Applications and everything they made (Actions, Roles, Rules, Punishments,
 * Issued Punishments, Punishment Reviews, Communications), Contacts, Identifiers, codes, proof-of-work and rate-limit
 * records. The schema and its migrations stay. Never on `index` (production); the site checks too that its database
 * is the development one, and prepares the seed again after (`prepareAccountSystem`, its test accounts).
 *
 * @example
 * const reset = await resetAccountSystem(server);
 * if (reset.reset) await prepareAccountSystem(server, { owner, rules, previewAccounts });
 */
export async function resetAccountSystem(server: AccountServer): Promise<AccountSystemReset> {
  const { database, fileStorage, application } = server;
  if (application.branch === "index") return { reset: false, reason: "branch-protected" };
  const files = await database.selectFrom("file").select("id").execute();
  const removal = await removeFiles(server, { fileIds: files.map(({ id }) => id) });
  if (!removal.removed) return { reset: false, reason: removal.reason };
  const prefix = fileAreaPrefix(application.branch, ACCOUNT_FILE_AREA);
  const left = await fileStorage.list(prefix);
  for (const { key } of left) await fileStorage.remove(key);
  if ((await fileStorage.list(prefix)).length > 0) return { reset: false, reason: "file-storage" };
  const order = await emptyingOrder(database);
  await inTransaction(database, async (transaction) => {
    for (const table of order) await sql`delete from ${sql.table(table)}`.execute(transaction);
  });
  return { reset: true, files: removal.count, objects: left.length };
}
