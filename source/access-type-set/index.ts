import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { ACCESS_TYPES, accessTypeOf, accessTypeTable, isAccessType } from "@sharadox/account-web-library/access-type";
import type { AccessType } from "@sharadox/account-web-library/access-type/type";
import type { AccessTypeSet } from "@sharadox/account-web-library/access-type-set/type";
import { inTransaction } from "@sharadox/database-web-library/transaction";

/**
 * Switches an Access of the account to a type (any Access, a sign-in's too, to any of the three), in one transaction:
 * its row leaves its type's table for the new one's, so it has exactly one at commit. The same type changes nothing.
 * An artificial-intelligence Access that becomes another type loses its public keys (`access_key`): only an artificial
 * intelligence registers its own.
 * Whoever may write the Access may do it: the way is `access-type:write`, which the caller checks.
 *
 * @example
 * await setAccessType(database, { accountId, accessId, type: "artificial-intelligence" }); // { set: true }
 */
export function setAccessType(
  database: Kysely<AccountDatabase>,
  { accountId, accessId, type }: { accountId: string; accessId: string; type: AccessType },
): Promise<AccessTypeSet> {
  if (!isAccessType(type)) return Promise.resolve({ set: false, reason: "access-type" });
  return inTransaction(database, async (transaction) => {
    const access = await transaction
      .selectFrom("access")
      .select(accessTypeOf("access.id").as("type"))
      .where("id", "=", accessId)
      .where("account_id", "=", accountId)
      .forUpdate()
      .executeTakeFirst();
    if (!access) return { set: false, reason: "access" };
    if (access.type === type) return { set: true };
    for (const other of ACCESS_TYPES.filter((one) => one !== type))
      await transaction.deleteFrom(accessTypeTable(other)).where("access_id", "=", accessId).execute();
    await transaction.insertInto(accessTypeTable(type)).values({ access_id: accessId }).execute();
    if (access.type === "artificial-intelligence")
      await transaction.deleteFrom("access_key").where("access_id", "=", accessId).execute();
    return { set: true };
  });
}
