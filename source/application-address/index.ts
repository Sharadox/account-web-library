import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  ApplicationAddressAdd,
  ApplicationAddressInput,
  ApplicationAddressDelete,
} from "@sharadox/account-web-library/application-address/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { isReturnAddress } from "@sharadox/account-web-library/return-address-check";
import {
  isReturnAddressPattern,
  matchesReturnAddressPattern,
} from "@sharadox/account-web-library/return-address-pattern";
import type { DeploymentEnvironment } from "@sharadox/account-web-library/deployment-environment/type";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/**
 * Whether a text may be registered as a return address: an address (`isReturnAddress`), or, with a `*`, a branch
 * pattern (`isReturnAddressPattern`); a `*` anywhere else is refused. Safe in the browser.
 *
 * @example
 * isApplicationAddress("https://*.development.application.micaelpires.com/api/sign-in/complete"); // true
 */
export function isApplicationAddress(address: string): boolean {
  return address.includes("*") ? isReturnAddressPattern(address) : isReturnAddress(address);
}

/**
 * Registers a return address for Sign In with… (only the owner): an absolute https address (http only on
 * `localhost` for development), without a fragment, or a branch pattern (`https://*.development.<host>/<path>`,
 * `isReturnAddressPattern`); a `*` anywhere else is refused. Authorization codes are sent only to an exact match, or,
 * off production, to a feature branch's deployment a pattern stands for (`isRegisteredReturnAddress`).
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
  if (!isApplicationAddress(address)) return { added: false, reason: "address-invalid" };
  await database
    .insertInto("application_address")
    .values({ application_id: applicationId, address })
    .onConflict((conflict) => conflict.columns(["application_id", "address"]).doNothing())
    .execute();
  return { added: true };
}

/**
 * Whether an Application may be sent back to an address (Sign In with…): one of its registered return addresses
 * exactly, on every deployment; or, only when the deployment issuing the code isn't production (`environment`,
 * production when not given), one its branch patterns stand for (`matchesReturnAddressPattern`: never `index`, never
 * another host or path). One read for the exact address, one for the patterns when needed.
 *
 * @example
 * await isRegisteredReturnAddress(database, { applicationId, returnAddress, environment: "preview" });
 */
export async function isRegisteredReturnAddress(
  database: Kysely<AccountDatabase>,
  {
    applicationId,
    returnAddress,
    environment = "production",
  }: { applicationId: string; returnAddress: string; environment?: DeploymentEnvironment },
): Promise<boolean> {
  const exact = await database
    .selectFrom("application_address")
    .select("id")
    .where("application_id", "=", applicationId)
    .where("address", "=", returnAddress)
    .executeTakeFirst();
  if (exact) return true;
  if (environment === "production") return false;
  const patterns = await database
    .selectFrom("application_address")
    .select("address")
    .where("application_id", "=", applicationId)
    .where("address", "like", "https://*.%")
    .execute();
  return patterns.some(({ address }) => matchesReturnAddressPattern(address, returnAddress));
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
