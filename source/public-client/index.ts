import type { Kysely } from "kysely";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/**
 * Declares a client any program may use without registering (an artificial intelligence agent, a command line tool):
 * never trusted, so people are always asked, and without addresses, so it can only use the device flow. Run it at
 * every deploy.
 *
 * @example
 * await syncPublicClient(database, { key: "artificial-intelligence-agent", name: "AI Agent" });
 */
export async function syncPublicClient(
  database: Kysely<AccountDatabase>,
  { key, name }: { key: string; name: string },
): Promise<void> {
  const result = await database
    .insertInto("client")
    .values({ id: uuidVersion7(), key, name, trusted: false })
    .onConflict((conflict) =>
      conflict
        .column("key")
        .doUpdateSet({ name })
        .where("client.application_id", "is", null)
        .where("client.trusted", "=", false),
    )
    .executeTakeFirst();
  if (!result.numInsertedOrUpdatedRows) throw new Error(`"${key}" is an application's client`);
}
