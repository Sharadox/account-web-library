import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  ApplicationAddressAddition,
  ApplicationAddressChange,
  ApplicationAddressRemoval,
} from "@sharadox/account-web-library/application-address/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";

/** Hosts an Application in development may return to over plain http. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Whether an address may be a return address: absolute https (http on this computer), no fragment or credentials. */
function isReturnAddress(address: string): boolean {
  if (address.length > 2000 || !URL.canParse(address)) return false;
  const url = new URL(address);
  if (url.hash || url.username || url.password) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
}

/**
 * Registers a return address for Sign In with… (only the owner): an absolute https address (http only on
 * `localhost` for development), without a fragment. Authorization codes are sent only to an exact match.
 *
 * @example
 * await addApplicationAddress(database, { actorAccountId, applicationId, address: "https://shop.example.com/back" });
 */
export async function addApplicationAddress(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId, address }: ApplicationAddressChange,
): Promise<ApplicationAddressAddition> {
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
  { actorAccountId, applicationId, address }: ApplicationAddressChange,
): Promise<ApplicationAddressRemoval> {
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
 *
 * @example
 * const addresses = await listApplicationAddresses(database, { applicationId });
 */
export async function listApplicationAddresses(
  database: Kysely<AccountDatabase>,
  { applicationId }: { applicationId: string },
): Promise<string[]> {
  const rows = await database
    .selectFrom("application_address")
    .select("address")
    .where("application_id", "=", applicationId)
    .orderBy("address")
    .execute();
  return rows.map(({ address }) => address);
}
