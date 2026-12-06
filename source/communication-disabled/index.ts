import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  CommunicationDisabling,
  CommunicationEnabling,
} from "@sharadox/account-web-library/communication-disabled/type";
import { isKey } from "@sharadox/account-web-library/key-check";

/** The key of Communications about Authentication Codes, and the start of every key that can never be turned off. */
export const AUTHENTICATION_CODE_COMMUNICATION = "authentication-code";

const required = (key: string) => key.startsWith(AUTHENTICATION_CODE_COMMUNICATION);

/**
 * Turns a Communication off for an account (in-application Notifications and Emails with that key), never one about
 * Authentication Codes. Turning it off twice changes nothing.
 *
 * @example
 * await disableCommunication(database, { accountId, key: "contact-added" });
 */
export async function disableCommunication(
  database: Kysely<AccountDatabase>,
  { accountId, key }: { accountId: string; key: string },
): Promise<CommunicationDisabling> {
  if (required(key)) return { disabled: false, reason: "required" };
  if (!isKey(key)) return { disabled: false, reason: "key-invalid" };
  await database
    .insertInto("communication_disabled")
    .values({ account_id: accountId, key })
    .onConflict((conflict) => conflict.columns(["account_id", "key"]).doNothing())
    .execute();
  return { disabled: true };
}

/**
 * Turns a Communication back on for an account.
 *
 * @example
 * await enableCommunication(database, { accountId, key: "contact-added" });
 */
export async function enableCommunication(
  database: Kysely<AccountDatabase>,
  { accountId, key }: { accountId: string; key: string },
): Promise<CommunicationEnabling> {
  await database
    .deleteFrom("communication_disabled")
    .where("account_id", "=", accountId)
    .where("key", "=", key)
    .execute();
  return { enabled: true };
}

/**
 * The keys of the Communications an account turned off, in order.
 *
 * @example
 * const disabled = await listDisabledCommunications(database, { accountId }); // ["contact-added"]
 */
export async function listDisabledCommunications(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<string[]> {
  const rows = await database
    .selectFrom("communication_disabled")
    .select("key")
    .where("account_id", "=", accountId)
    .orderBy("key")
    .execute();
  return rows.map(({ key }) => key);
}

/**
 * Whether a Communication may be sent to an account (always, for Authentication Codes): ask before every Notification
 * or Email that isn't a code.
 *
 * @example
 * if (await isCommunicationEnabled(database, { accountId, key: "contact-added" })) await notify();
 */
export async function isCommunicationEnabled(
  database: Kysely<AccountDatabase>,
  { accountId, key }: { accountId: string; key: string },
): Promise<boolean> {
  if (required(key)) return true;
  const row = await database
    .selectFrom("communication_disabled")
    .select("id")
    .where("account_id", "=", accountId)
    .where("key", "=", key)
    .executeTakeFirst();
  return row === undefined;
}
