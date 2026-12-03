import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { syncApplication } from "@sharadox/account-web-library/application-sync";

/**
 * For tests: a trusted application, `platform`, that signs people in. Returns its client's id.
 *
 * @example
 * const clientId = await createTestClient(memory.database);
 */
export async function createTestClient(database: Kysely<AccountDatabase>): Promise<string> {
  await syncApplication(database, {
    key: "platform",
    name: "Platform",
    permissions: [{ key: "platform.job.read", description: "See jobs" }],
    roles: [{ key: "member", name: "Member", permissions: ["platform.job.read"], default: true }],
    client: {
      redirectAddresses: ["https://platform.example.com/callback"],
      afterLogoutAddresses: ["https://platform.example.com/"],
      backChannelLogoutAddress: "https://platform.example.com/api/logout",
    },
  });
  return (await database.selectFrom("client").select("id").where("key", "=", "platform").executeTakeFirstOrThrow()).id;
}
