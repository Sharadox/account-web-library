import { decryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountLanguage } from "@sharadox/account-web-library/account-language";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import {
  hasApplicationAccount,
  isCommunicationEnabled,
  isCommunicationRequired,
} from "@sharadox/account-web-library/communication-disabled";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { sealCommunicationDisable } from "@sharadox/account-web-library/communication-disable-link";
import type {
  ApplicationCommunication,
  ApplicationCommunicationCreate,
  ApplicationCommunicationDelete,
  ApplicationCommunicationReading,
  CommunicationSend,
  CommunicationSent,
} from "@sharadox/account-web-library/communication/type";
import { identifierRowId } from "@sharadox/account-web-library/identifier-row";
import { isSystemIdentifier } from "@sharadox/account-web-library/system-identifier-check";
import { isUuid } from "@sharadox/account-web-library/uuid-check";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/**
 * Whether a column names an Application of the same bell as `applicationId`: itself, its parent, and every
 * sub-Application of either (one sign-in, one bell).
 */
const ofSameBell = (column: string, applicationId: string) => sql<boolean>`${sql.ref(column)} in (
  select ${applicationId}::uuid
  union select parent_application_id from sub_application where application_id = ${applicationId}
  union select sibling.application_id from sub_application sibling
    where sibling.parent_application_id = ${applicationId}
      or sibling.parent_application_id = (select parent_application_id from sub_application where application_id = ${applicationId}))`;

/**
 * Puts a Communication in an account's bell in an Application it has an Application Account in (the `application`
 * type; a `communication` row added the first time), unless the account turned it off there or it never goes there
 * (Authentication Codes).
 *
 * @example
 * await createApplicationCommunication(database, { accountId, applicationId, identifier: "punishment-issued" });
 */
export async function createApplicationCommunication(
  database: Kysely<AccountDatabase>,
  {
    accountId,
    applicationId,
    identifier,
    now = Date.now(),
  }: { accountId: string; applicationId: string; identifier: string; now?: number },
): Promise<ApplicationCommunicationCreate> {
  if (!isSystemIdentifier(identifier)) return { created: false, reason: "system-identifier-invalid" };
  if (!(await hasApplicationAccount(database, accountId, applicationId)))
    return { created: false, reason: "application-account" };
  if (!(await isCommunicationEnabled(database, { accountId, identifier, type: "application", applicationId })))
    return { created: false, reason: "disabled" };
  const communicationId = await identifierRowId(database, "communication", identifier);
  const entry = await database
    .insertInto("application_communication")
    .values({
      account_id: accountId,
      application_id: applicationId,
      communication_id: communicationId,
      created_at: new Date(now),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { created: true, applicationCommunicationId: entry.id };
}

/**
 * Sends a Communication to an account on every type it goes on: in its bell in the server's own Application (or the
 * `applicationIdentifier` sending it; once set up, and while the account has an Application Account there), and by Email to each of its Contacts
 * (but `exceptContactIds`), each where the account didn't turn it off, in the account's language. Each Email carries
 * the link that turns it off for its Contact (none for a required Communication). The bell comes first, so it shows the
 * Communication without waiting on the Emails; a failing Email stops the sending and takes the bell entry back, so
 * sending again doesn't repeat it. `channels` narrows one sending to the bell, the Emails, or both (never past the
 * account's settings).
 *
 * @example
 * await communicate(server, { accountId, content: { type: "contact-added", address } });
 */
export async function communicate(
  server: AccountServer,
  {
    accountId,
    content,
    applicationIdentifier = server.application.identifier,
    exceptContactIds = [],
    channels = { application: true, contacts: true },
    now = Date.now(),
  }: CommunicationSend,
): Promise<CommunicationSent> {
  const { database } = server;
  const identifier = content.type;
  // The bell first: it shows the Communication at once, without waiting on the Emails.
  const application = await database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", applicationIdentifier))
    .executeTakeFirst();
  const entry =
    application && channels.application
      ? await createApplicationCommunication(database, { accountId, applicationId: application.id, identifier, now })
      : ({ created: false } as const);
  const contacts = !channels.contacts
    ? []
    : await database
        .selectFrom("account_contact")
        .innerJoin("email", "email.contact_id", "account_contact.contact_id")
        .select(["account_contact.contact_id", "email.address_ciphertext"])
        .where("account_contact.account_id", "=", accountId)
        .orderBy("email.created_at")
        .orderBy("email.id")
        .execute();
  const required = await isCommunicationRequired(database, identifier);
  const language = await accountLanguage(server, { accountId });
  let sent = 0;
  try {
    for (const { contact_id: contactId, address_ciphertext } of contacts) {
      if (exceptContactIds.includes(contactId)) continue;
      if (!(await isCommunicationEnabled(database, { accountId, identifier, type: "contact", contactId }))) continue;
      const ticket = required
        ? {}
        : { disablingTicket: sealCommunicationDisable(server, { accountId, identifier, contactId, now }) };
      // Opened only to send to it.
      const address = await decryptEmailAddress(server.keyring, address_ciphertext);
      await server.emailChannel.communicate({ address, language, content, ...ticket });
      sent += 1;
    }
  } catch (error) {
    // Sending again (as the inactivity warnings do) puts it back: one entry, not one per try.
    if (entry.created)
      await database
        .deleteFrom("application_communication")
        .where("id", "=", entry.applicationCommunicationId)
        .execute();
    throw error;
  }
  return { application: entry.created, contacts: sent };
}

/**
 * The Communications in an account's bell in an Application, newest first, each with its Application (its words are
 * that Application's) and when it was read (null: unread). One sign-in, one bell: an Application's bell holds those of
 * its parent and of every sub-Application of either too (the platform's in the account site's bell, and the other way).
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const communications = await listApplicationCommunications(database, { accountId, applicationId });
 */
export async function listApplicationCommunications(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId, ...page }: { accountId: string; applicationId: string } & PageInput,
): Promise<Page<ApplicationCommunication>> {
  const query = database
    .selectFrom("application_communication")
    .innerJoin("communication", "communication.id", "application_communication.communication_id")
    .innerJoin("application", "application.id", "application_communication.application_id")
    .leftJoin(
      "application_communication_read",
      "application_communication_read.application_communication_id",
      "application_communication.id",
    )
    .select([
      "application_communication.id",
      "application.identifier as application_identifier",
      "communication.identifier",
      "application_communication.created_at",
      "application_communication_read.created_at as read_at",
    ])
    .where("application_communication.account_id", "=", accountId)
    .where(ofSameBell("application_communication.application_id", applicationId));
  const { items, nextCursor } = await readPage(
    query,
    [
      { expression: sql.ref("application_communication.created_at"), direction: "desc", type: "timestamp" },
      { expression: sql.ref("application_communication.id"), direction: "desc", type: "uuid" },
    ],
    page,
  );
  return {
    items: items.map(({ id, application_identifier, identifier, created_at, read_at }) => ({
      id,
      applicationIdentifier: application_identifier,
      identifier,
      createdAt: created_at,
      readAt: read_at,
    })),
    nextCursor,
  };
}

const owned = async (database: Kysely<AccountDatabase>, accountId: string, applicationCommunicationId: string) =>
  isUuid(applicationCommunicationId) &&
  (await database
    .selectFrom("application_communication")
    .select("id")
    .where("id", "=", applicationCommunicationId)
    .where("account_id", "=", accountId)
    .executeTakeFirst()) !== undefined;

/**
 * How many of an account's Communications in an Application (its bell, with its parent's and sub-Applications') are
 * unread: the bell's badge, whatever page the bell shows.
 *
 * @example
 * const unread = await countUnreadApplicationCommunications(database, { accountId, applicationId });
 */
export async function countUnreadApplicationCommunications(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId }: { accountId: string; applicationId: string },
): Promise<number> {
  const { count } = await database
    .selectFrom("application_communication")
    .leftJoin(
      "application_communication_read",
      "application_communication_read.application_communication_id",
      "application_communication.id",
    )
    .select((expression) => expression.fn.countAll<string>().as("count"))
    .where("application_communication.account_id", "=", accountId)
    .where(ofSameBell("application_communication.application_id", applicationId))
    .where("application_communication_read.id", "is", null)
    .executeTakeFirstOrThrow();
  return Number(count);
}

/**
 * Marks one of the Communications in the account's bell read (the first time counts).
 *
 * @example
 * await markApplicationCommunicationRead(database, { accountId, applicationCommunicationId });
 */
export async function markApplicationCommunicationRead(
  database: Kysely<AccountDatabase>,
  {
    accountId,
    applicationCommunicationId,
    now = Date.now(),
  }: { accountId: string; applicationCommunicationId: string; now?: number },
): Promise<ApplicationCommunicationReading> {
  if (!(await owned(database, accountId, applicationCommunicationId))) return { read: false, reason: "none" };
  await database
    .insertInto("application_communication_read")
    .values({ application_communication_id: applicationCommunicationId, created_at: new Date(now) })
    .onConflict((conflict) => conflict.column("application_communication_id").doNothing())
    .execute();
  return { read: true };
}

/**
 * Deletes one of the Communications in the account's bell: nothing of it is kept.
 *
 * @example
 * await deleteApplicationCommunication(database, { accountId, applicationCommunicationId });
 */
export async function deleteApplicationCommunication(
  database: Kysely<AccountDatabase>,
  { accountId, applicationCommunicationId }: { accountId: string; applicationCommunicationId: string },
): Promise<ApplicationCommunicationDelete> {
  if (!(await owned(database, accountId, applicationCommunicationId))) return { deleted: false, reason: "none" };
  await database.deleteFrom("application_communication").where("id", "=", applicationCommunicationId).execute();
  return { deleted: true };
}
