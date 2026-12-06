import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  CommunicationDisabling,
  CommunicationEnabling,
} from "@sharadox/account-web-library/communication-disabled/type";
import type { CommunicationView } from "@sharadox/account-web-library/communication-list/type";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { kindId } from "@sharadox/account-web-library/kind";
import { isSystemIdentifier } from "@sharadox/account-web-library/system-identifier-check";

/** The identifier of Communications about Authentication Codes (required: never turned off). */
export const AUTHENTICATION_CODE_COMMUNICATION = "authentication-code";

/** The identifier of the Communication sent to an account's other Emails when one is added (required). */
export const CONTACT_ADDED_COMMUNICATION = "contact-added";

/**
 * Whether a Communication is required (a `required_communication` row: Authentication Codes, an Email added), so it
 * can never be turned off.
 *
 * @example
 * await isCommunicationRequired(database, "contact-added"); // true
 */
export async function isCommunicationRequired(database: Kysely<AccountDatabase>, identifier: string): Promise<boolean> {
  const row = await database
    .selectFrom("required_communication")
    .innerJoin("communication", "communication.id", "required_communication.communication_id")
    .select("required_communication.id")
    .where(identifierIs("communication.identifier", identifier))
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Turns a Communication off for an account (in-application Notifications and Emails with that identifier), never a
 * required one. A Communication not seen before becomes a row of `communication`. Turning it off twice changes
 * nothing.
 *
 * @example
 * await disableCommunication(database, { accountId, identifier: "inactivity-warning" });
 */
export async function disableCommunication(
  database: Kysely<AccountDatabase>,
  { accountId, identifier }: { accountId: string; identifier: string },
): Promise<CommunicationDisabling> {
  if (!isSystemIdentifier(identifier.toLowerCase())) return { disabled: false, reason: "system-identifier-invalid" };
  if (await isCommunicationRequired(database, identifier)) return { disabled: false, reason: "required" };
  const communicationId = await kindId(database, "communication", identifier.toLowerCase());
  await database
    .insertInto("communication_disabled")
    .values({ account_id: accountId, communication_id: communicationId })
    .onConflict((conflict) => conflict.columns(["account_id", "communication_id"]).doNothing())
    .execute();
  return { disabled: true };
}

/**
 * Turns a Communication back on for an account.
 *
 * @example
 * await enableCommunication(database, { accountId, identifier: "inactivity-warning" });
 */
export async function enableCommunication(
  database: Kysely<AccountDatabase>,
  { accountId, identifier }: { accountId: string; identifier: string },
): Promise<CommunicationEnabling> {
  await database
    .deleteFrom("communication_disabled")
    .where("account_id", "=", accountId)
    .where("communication_id", "in", (query) =>
      query.selectFrom("communication").select("id").where(identifierIs("identifier", identifier)),
    )
    .execute();
  return { enabled: true };
}

/**
 * The identifiers of the Communications an account turned off, in order.
 *
 * @example
 * const disabled = await listDisabledCommunications(database, { accountId }); // ["inactivity-warning"]
 */
export async function listDisabledCommunications(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<string[]> {
  const rows = await database
    .selectFrom("communication_disabled")
    .innerJoin("communication", "communication.id", "communication_disabled.communication_id")
    .select("communication.identifier")
    .where("communication_disabled.account_id", "=", accountId)
    .orderBy("communication.identifier")
    .execute();
  return rows.map(({ identifier }) => identifier);
}

/**
 * Every Communication the system knows (its `communication` rows), in order, each with whether it is required and
 * whether it is on for the account: what the Communications card lists.
 *
 * @example
 * const communications = await listCommunications(database, { accountId });
 * // [{ identifier: "authentication-code", required: true, enabled: true }, …]
 */
export async function listCommunications(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<CommunicationView[]> {
  const rows = await database
    .selectFrom("communication")
    .leftJoin("required_communication", "required_communication.communication_id", "communication.id")
    .leftJoin("communication_disabled", (join) =>
      join
        .onRef("communication_disabled.communication_id", "=", "communication.id")
        .on("communication_disabled.account_id", "=", accountId),
    )
    .select([
      "communication.identifier",
      "required_communication.id as required",
      "communication_disabled.id as disabled",
    ])
    .orderBy("communication.identifier")
    .execute();
  return rows.map(({ identifier, required, disabled }) => ({
    identifier,
    required: required !== null,
    enabled: disabled === null,
  }));
}

/**
 * Whether a Communication may be sent to an account (always, for a required one): ask before every Notification or
 * Email that isn't a code.
 *
 * @example
 * if (await isCommunicationEnabled(database, { accountId, identifier: "inactivity-warning" })) await notify();
 */
export async function isCommunicationEnabled(
  database: Kysely<AccountDatabase>,
  { accountId, identifier }: { accountId: string; identifier: string },
): Promise<boolean> {
  const row = await database
    .selectFrom("communication_disabled")
    .innerJoin("communication", "communication.id", "communication_disabled.communication_id")
    .select("communication_disabled.id")
    .where("communication_disabled.account_id", "=", accountId)
    .where(identifierIs("communication.identifier", identifier))
    .executeTakeFirst();
  return row === undefined;
}
