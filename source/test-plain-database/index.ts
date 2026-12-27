import { sql, type Kysely } from "kysely";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import { migrate } from "@sharadox/database-web-library/migration";
import { migrateProtection } from "@sharadox/protection-web-library/protection-migrate";
import { ACCOUNT_MIGRATION_TABLE, accountMigrations } from "@sharadox/account-web-library/account-migration";
import type {
  PlainAccountServerDatabase,
  PlainTestAccount,
} from "@sharadox/account-web-library/test-plain-database/type";

/** The migration that encrypted the four personal columns: a plain database stops before it. */
const FIELD_ENCRYPTION = "0020-field-encryption";

/**
 * For tests of the field encryption: an account server database in memory as the migrations before
 * `0020-field-encryption` left it (Names, Identifiers, Emails and Punishment Review statements in plain text),
 * looking in `account`.
 *
 * @example
 * const plain = await createPlainTestAccountDatabase();
 * await createPlainTestAccount(plain.database, "Ana");
 * await migrateAccountSystem(plain.database, { keyring: TEST_FIELD_KEYRING });
 */
export async function createPlainTestAccountDatabase(): Promise<MemoryDatabase<PlainAccountServerDatabase>> {
  const memory = await createMemoryDatabase<PlainAccountServerDatabase>();
  await migrateProtection(memory.database);
  await migrate(
    memory.database,
    accountMigrations.filter(({ name }) => name < FIELD_ENCRYPTION),
    { table: ACCOUNT_MIGRATION_TABLE },
  );
  await sql`set search_path to "account", "public"`.execute(memory.database);
  return memory;
}

/**
 * For tests of the field encryption: an account written as the account system wrote it before
 * `0020-field-encryption`: Name and Identifier `identifier`, Email `<identifier in lowercase>@example.com` as its
 * Contact Authentication Method, in one transaction.
 *
 * @example
 * const ana = await createPlainTestAccount(plain.database, "Ana");
 */
export function createPlainTestAccount(
  database: Kysely<PlainAccountServerDatabase>,
  identifier: string,
): Promise<PlainTestAccount> {
  return database.transaction().execute(async (transaction) => {
    const account = await transaction
      .insertInto("account")
      .values({ name: identifier })
      .returning("id")
      .executeTakeFirstOrThrow();
    const identifierRow = await transaction
      .insertInto("identifier")
      .values({ value: identifier })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("account_identifier")
      .values({ account_id: account.id, identifier_id: identifierRow.id })
      .execute();
    const contact = await transaction.insertInto("contact").defaultValues().returning("id").executeTakeFirstOrThrow();
    await transaction
      .insertInto("email")
      .values({ contact_id: contact.id, address: `${identifier.toLowerCase()}@example.com` })
      .execute();
    const link = await transaction
      .insertInto("account_contact")
      .values({ account_id: account.id, contact_id: contact.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    const method = await transaction
      .insertInto("authentication_method")
      .values({ account_id: account.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("contact_authentication_method")
      .values({ authentication_method_id: method.id, account_contact_id: link.id })
      .execute();
    return {
      accountId: account.id,
      identifierId: identifierRow.id,
      contactId: contact.id,
      authenticationMethodId: method.id,
    };
  });
}
