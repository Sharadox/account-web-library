import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  ApplicationAddressAdd,
  ApplicationAddressInput,
  ApplicationAddressDelete,
} from "@sharadox/account-web-library/application-address/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { isReturnAddress } from "@sharadox/account-web-library/return-address-check";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/**
 * Registers a return address for Sign In with… (only the owner): an absolute https address (http only on
 * `localhost` for development), without a fragment. Authorization codes are sent only to an exact match.
 *
 * @example
 * await addApplicationAddress(database, { actorAccountId, applicationId, address: "https://shop.example.com/back" });
 */
export async function addApplicationAddress(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId, address }: ApplicationAddressInput,
): Promise<ApplicationAddressAdd> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { added: false, reason: "owner" };
  if (!isReturnAddress(address)) return { added: false, reason: "address-invalid" };
  await database
    .insertInto("application_address")
    .values({ application_id: applicationId, address })
    .onConflict((conflict) => conflict.columns(["application_id", "address"]).doNothing())
    .execute();
  return { added: true };
}

/**
 * Removes a return address (only the owner).
 *
 * @example
 * await removeApplicationAddress(database, { actorAccountId, applicationId, address });
 */
export async function removeApplicationAddress(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId, address }: ApplicationAddressInput,
): Promise<ApplicationAddressDelete> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { removed: false, reason: "owner" };
  await database
    .deleteFrom("application_address")
    .where("application_id", "=", applicationId)
    .where("address", "=", address)
    .execute();
  return { removed: true };
}

/**
 * An Application's return addresses, in order.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const addresses = await listApplicationAddresses(database, { applicationId });
 */
export async function listApplicationAddresses(
  database: Kysely<AccountDatabase>,
  { applicationId, ...page }: { applicationId: string } & PageInput,
): Promise<Page<string>> {
  const { items, nextCursor } = await readPage(
    database.selectFrom("application_address").select("address").where("application_id", "=", applicationId),
    [
      { expression: sql.ref("address"), direction: "asc", type: "text" },
      { expression: sql.ref("id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  return { items: items.map(({ address }) => address), nextCursor };
}
