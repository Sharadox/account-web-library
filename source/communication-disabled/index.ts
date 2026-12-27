import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { decryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  CommunicationDisable,
  CommunicationEnable,
  CommunicationSetting,
} from "@sharadox/account-web-library/communication-disabled/type";
import type { CommunicationView } from "@sharadox/account-web-library/communication-list/type";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { identifierRowId } from "@sharadox/account-web-library/identifier-row";
import { isSystemIdentifier } from "@sharadox/account-web-library/system-identifier-check";
import { isUuid } from "@sharadox/account-web-library/uuid-check";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/** The identifier of Communications about Authentication Codes (required: never turned off; only to Contacts). */
export const AUTHENTICATION_CODE_COMMUNICATION = "authentication-code";

/** The identifier of the Communication sent to an account when an Email is added to it. */
export const CONTACT_ADDED_COMMUNICATION = "contact-added";

/** The identifier of the Communication sent to an account an Application punished. */
export const PUNISHMENT_ISSUED_COMMUNICATION = "punishment-issued";

/** The identifier of the Communication sent to an account when its Punishment Review is decided. */
export const PUNISHMENT_REVIEW_DECIDED_COMMUNICATION = "punishment-review-decided";

/** The identifier of the Communication sent to an account when the owner of an Application lifts its Punishment. */
export const PUNISHMENT_LIFTED_COMMUNICATION = "punishment-lifted";

/**
 * Whether a Communication is required (a `required_communication` row: Authentication Codes), so it can never be
 * turned off.
 *
 * @example
 * await isCommunicationRequired(database, "authentication-code"); // true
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

/** The account's link to one of its Contacts (undefined: not its Contact). */
const accountContactId = async (database: Kysely<AccountDatabase>, accountId: string, contactId: string) =>
  isUuid(contactId)
    ? (
        await database
          .selectFrom("account_contact")
          .select("id")
          .where("account_id", "=", accountId)
          .where("contact_id", "=", contactId)
          .executeTakeFirst()
      )?.id
    : undefined;

/** Whether the account has an Application Account in an Application. */
export const hasApplicationAccount = async (
  database: Kysely<AccountDatabase>,
  accountId: string,
  applicationId: string,
): Promise<boolean> =>
  isUuid(applicationId) &&
  (await database
    .selectFrom("application_account")
    .select("id")
    .where("account_id", "=", accountId)
    .where("application_id", "=", applicationId)
    .executeTakeFirst()) !== undefined;

/**
 * Turns a Communication off for an account, in an Application (`type: "application"`: no entry in the bell) or for
 * one of its Contacts (`type: "contact"`: no Email to it), never a required one. A Communication not seen before
 * becomes a row of `communication`, on every type. Turning it off twice changes nothing.
 *
 * @example
 * await disableCommunication(database, { accountId, identifier: "inactivity-warning", type: "contact", contactId });
 */
export async function disableCommunication(
  database: Kysely<AccountDatabase>,
  setting: CommunicationSetting,
): Promise<CommunicationDisable> {
  const identifier = setting.identifier.toLowerCase();
  if (!isSystemIdentifier(identifier)) return { disabled: false, reason: "system-identifier-invalid" };
  if (await isCommunicationRequired(database, identifier)) return { disabled: false, reason: "required" };
  if (setting.type === "application") {
    if (!(await hasApplicationAccount(database, setting.accountId, setting.applicationId)))
      return { disabled: false, reason: "application-account" };
    const communicationId = await identifierRowId(database, "communication", identifier);
    await database
      .insertInto("application_communication_disabled")
      .values({
        account_id: setting.accountId,
        application_id: setting.applicationId,
        communication_id: communicationId,
      })
      .onConflict((conflict) => conflict.columns(["account_id", "application_id", "communication_id"]).doNothing())
      .execute();
    return { disabled: true };
  }
  const linkId = await accountContactId(database, setting.accountId, setting.contactId);
  if (linkId === undefined) return { disabled: false, reason: "contact" };
  const communicationId = await identifierRowId(database, "communication", identifier);
  await database
    .insertInto("contact_communication_disabled")
    .values({ account_contact_id: linkId, communication_id: communicationId })
    .onConflict((conflict) => conflict.columns(["account_contact_id", "communication_id"]).doNothing())
    .execute();
  return { disabled: true };
}

/** The ids of the Communication with an identifier (one at most), for a subquery. */
const communicationIds = (database: Kysely<AccountDatabase>, identifier: string) =>
  database.selectFrom("communication").select("id").where(identifierIs("identifier", identifier));

/**
 * Turns a Communication back on for an account, in an Application or for one of its Contacts.
 *
 * @example
 * await enableCommunication(database, { accountId, identifier: "inactivity-warning", type: "application" });
 */
export async function enableCommunication(
  database: Kysely<AccountDatabase>,
  setting: CommunicationSetting,
): Promise<CommunicationEnable> {
  if (setting.type === "application") {
    if (!(await hasApplicationAccount(database, setting.accountId, setting.applicationId)))
      return { enabled: false, reason: "application-account" };
    await database
      .deleteFrom("application_communication_disabled")
      .where("account_id", "=", setting.accountId)
      .where("application_id", "=", setting.applicationId)
      .where("communication_id", "in", communicationIds(database, setting.identifier))
      .execute();
    return { enabled: true };
  }
  const linkId = await accountContactId(database, setting.accountId, setting.contactId);
  if (linkId === undefined) return { enabled: false, reason: "contact" };
  await database
    .deleteFrom("contact_communication_disabled")
    .where("account_contact_id", "=", linkId)
    .where("communication_id", "in", communicationIds(database, setting.identifier))
    .execute();
  return { enabled: true };
}

/**
 * Every Communication the system knows, in order, each with whether it is required, whether it is on in an
 * Application (null: never sent there, as Authentication Codes) and for each of the account's Contacts (null: never
 * sent to Contacts): what the Communications screen lists.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const settings = await listCommunicationSettings(database, { keyring, accountId, applicationId });
 * // [{ identifier: "authentication-code", required: true, application: null, contacts: [{ contactId, address, enabled: true }] }, …]
 */
export async function listCommunicationSettings(
  database: Kysely<AccountDatabase>,
  {
    keyring,
    accountId,
    applicationId,
    ...page
  }: { keyring: FieldKeyring; accountId: string; applicationId: string } & PageInput,
): Promise<Page<CommunicationView>> {
  const [{ items: communications, nextCursor }, types, contactRows, applicationOff, contactOff] = await Promise.all([
    readPage(
      database
        .selectFrom("communication")
        .leftJoin("required_communication", "required_communication.communication_id", "communication.id")
        .select(["communication.id", "communication.identifier", "required_communication.id as required"]),
      [
        { expression: sql.ref("communication.identifier"), direction: "asc", type: "text" },
        { expression: sql.ref("communication.id"), direction: "asc", type: "uuid" },
      ],
      page,
    ),
    database
      .selectFrom("communication_application")
      .select(["communication_id", sql<string>`${"application"}::text`.as("identifier")])
      .unionAll(
        database
          .selectFrom("communication_contact")
          .select(["communication_id", sql<string>`${"contact"}::text`.as("identifier")]),
      )
      .execute(),
    database
      .selectFrom("account_contact")
      .innerJoin("email", "email.contact_id", "account_contact.contact_id")
      .select(["account_contact.id", "account_contact.contact_id", "email.address_ciphertext"])
      .where("account_contact.account_id", "=", accountId)
      .execute(),
    database
      .selectFrom("application_communication_disabled")
      .select("communication_id")
      .where("account_id", "=", accountId)
      .where("application_id", "=", applicationId)
      .execute(),
    database
      .selectFrom("contact_communication_disabled")
      .innerJoin("account_contact", "account_contact.id", "contact_communication_disabled.account_contact_id")
      .select(["contact_communication_disabled.account_contact_id", "contact_communication_disabled.communication_id"])
      .where("account_contact.account_id", "=", accountId)
      .execute(),
  ]);
  // Opened, then in alphabetical order (the database can't sort what it can't read).
  const contacts = (
    await Promise.all(
      contactRows.map(async ({ address_ciphertext, ...contact }) => ({
        ...contact,
        address: await decryptEmailAddress(keyring, address_ciphertext),
      })),
    )
  ).sort((one, other) => one.address.localeCompare(other.address));
  const on = (communicationId: string, type: string) =>
    types.some((row) => row.communication_id === communicationId && row.identifier === type);
  const offInApplication = new Set(applicationOff.map(({ communication_id }) => communication_id));
  const offForContact = new Set(contactOff.map((row) => `${row.account_contact_id} ${row.communication_id}`));
  const items = communications.map(({ id, identifier, required }) => ({
    identifier,
    required: required !== null,
    application: on(id, "application") ? !offInApplication.has(id) : null,
    contacts: on(id, "contact")
      ? contacts.map((contact) => ({
          contactId: contact.contact_id,
          address: contact.address,
          enabled: !offForContact.has(`${contact.id} ${id}`),
        }))
      : null,
  }));
  return { items, nextCursor };
}

/**
 * Whether a Communication may be sent to an account in an Application it has an Application Account in, or to one of its Contacts: it goes on that
 * type and isn't turned off there (a required one always, on its types). Ask before every entry of the bell or Email
 * that isn't a code.
 *
 * @example
 * if (await isCommunicationEnabled(database, { accountId, identifier, type: "contact", contactId })) await send();
 */
export async function isCommunicationEnabled(
  database: Kysely<AccountDatabase>,
  setting: CommunicationSetting,
): Promise<boolean> {
  const linkId =
    setting.type === "contact" ? await accountContactId(database, setting.accountId, setting.contactId) : null;
  if (linkId === undefined) return false;
  if (
    setting.type === "application" &&
    !(await hasApplicationAccount(database, setting.accountId, setting.applicationId))
  )
    return false;
  const communication = await database
    .selectFrom("communication")
    .leftJoin(
      `communication_${setting.type} as type_row` as "communication_application as type_row",
      "type_row.communication_id",
      "communication.id",
    )
    .select(["communication.id", "type_row.id as typed"])
    .where(identifierIs("communication.identifier", setting.identifier))
    .executeTakeFirst();
  // A Communication not seen before goes on every type, and nobody turned it off.
  if (!communication) return true;
  if (communication.typed === null) return false;
  const off =
    linkId === null
      ? await database
          .selectFrom("application_communication_disabled")
          .select("id")
          .where("account_id", "=", setting.accountId)
          .where("application_id", "=", (setting as { applicationId: string }).applicationId)
          .where("communication_id", "=", communication.id)
          .executeTakeFirst()
      : await database
          .selectFrom("contact_communication_disabled")
          .select("id")
          .where("account_contact_id", "=", linkId)
          .where("communication_id", "=", communication.id)
          .executeTakeFirst();
  return off === undefined;
}
