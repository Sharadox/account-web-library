import type { Kysely } from "kysely";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  CommunicationDisabling,
  CommunicationEnabling,
} from "@sharadox/account-web-library/communication-disabled/type";
import { isSystemIdentifier } from "@sharadox/account-web-library/system-identifier-check";

/** The identifier of Communications about Authentication Codes, and the start of every identifier that can never be turned off. */
export const AUTHENTICATION_CODE_COMMUNICATION = "authentication-code";

const required = (identifier: string) => identifier.startsWith(AUTHENTICATION_CODE_COMMUNICATION);

/**
 * Turns a Communication off for an account (in-application Notifications and Emails with that identifier), never one about
 * Authentication Codes. Turning it off twice changes nothing.
 *
 * @example
 * await disableCommunication(database, { accountId, identifier: "contact-added" });
 */
export async function disableCommunication(
  database: Kysely<AccountDatabase>,
  { accountId, identifier }: { accountId: string; identifier: string },
): Promise<CommunicationDisabling> {
  if (required(identifier)) return { disabled: false, reason: "required" };
  if (!isSystemIdentifier(identifier)) return { disabled: false, reason: "system-identifier-invalid" };
  await database
    .insertInto("communication_disabled")
    .values({ account_id: accountId, identifier })
    .onConflict((conflict) => conflict.expression(identifierConflict("account_id")).doNothing())
    .execute();
  return { disabled: true };
}

/**
 * Turns a Communication back on for an account.
 *
 * @example
 * await enableCommunication(database, { accountId, identifier: "contact-added" });
 */
export async function enableCommunication(
  database: Kysely<AccountDatabase>,
  { accountId, identifier }: { accountId: string; identifier: string },
): Promise<CommunicationEnabling> {
  await database
    .deleteFrom("communication_disabled")
    .where("account_id", "=", accountId)
    .where(identifierIs("identifier", identifier))
    .execute();
  return { enabled: true };
}

/**
 * The identifiers of the Communications an account turned off, in order.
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
    .select("identifier")
    .where("account_id", "=", accountId)
    .orderBy("identifier")
    .execute();
  return rows.map(({ identifier }) => identifier);
}

/**
 * Whether a Communication may be sent to an account (always, for Authentication Codes): ask before every Notification
 * or Email that isn't a code.
 *
 * @example
 * if (await isCommunicationEnabled(database, { accountId, identifier: "contact-added" })) await notify();
 */
export async function isCommunicationEnabled(
  database: Kysely<AccountDatabase>,
  { accountId, identifier }: { accountId: string; identifier: string },
): Promise<boolean> {
  if (required(identifier)) return true;
  const row = await database
    .selectFrom("communication_disabled")
    .select("id")
    .where("account_id", "=", accountId)
    .where(identifierIs("identifier", identifier))
    .executeTakeFirst();
  return row === undefined;
}
