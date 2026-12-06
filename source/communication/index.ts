import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountLanguage } from "@sharadox/account-web-library/account-language";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import {
  hasApplicationAccount,
  isCommunicationEnabled,
  isCommunicationRequired,
} from "@sharadox/account-web-library/communication-disabled";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { sealCommunicationDisabling } from "@sharadox/account-web-library/communication-disabling-link";
import type {
  ApplicationCommunication,
  ApplicationCommunicationCreation,
  ApplicationCommunicationDeletion,
  ApplicationCommunicationReading,
  CommunicationSending,
  CommunicationSent,
} from "@sharadox/account-web-library/communication/type";
import { kindId } from "@sharadox/account-web-library/kind";
import { isSystemIdentifier } from "@sharadox/account-web-library/system-identifier-check";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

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
): Promise<ApplicationCommunicationCreation> {
  if (!isSystemIdentifier(identifier)) return { created: false, reason: "system-identifier-invalid" };
  if (!(await hasApplicationAccount(database, accountId, applicationId)))
    return { created: false, reason: "application-account" };
  if (!(await isCommunicationEnabled(database, { accountId, identifier, type: "application", applicationId })))
    return { created: false, reason: "disabled" };
  const communicationId = await kindId(database, "communication", identifier);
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
 * Sends a Communication to an account on every type it goes on: in its bell in the server's own Application (once set
 * up, and while the account has an Application Account there), and by Email to each of its Contacts
 * (but `exceptContactIds`), each where the account didn't turn it off, in the account's language. Each Email carries
 * the link that turns it off for its Contact (none for a required Communication). The bell comes first, so it shows the
 * Communication without waiting on the Emails; a failing Email stops the sending and takes the bell entry back, so
 * sending again doesn't repeat it.
 *
 * @example
 * await communicate(server, { accountId, content: { kind: "contact-added", address } });
 */
export async function communicate(
  server: AccountServer,
  { accountId, content, exceptContactIds = [], now = Date.now() }: CommunicationSending,
): Promise<CommunicationSent> {
  const { database } = server;
  const identifier = content.kind;
  // The bell first: it shows the Communication at once, without waiting on the Emails.
  const application = await database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", server.application.identifier))
    .executeTakeFirst();
  const entry = application
    ? await createApplicationCommunication(database, { accountId, applicationId: application.id, identifier, now })
    : ({ created: false } as const);
  const contacts = await database
    .selectFrom("account_contact")
    .innerJoin("email", "email.contact_id", "account_contact.contact_id")
    .select(["account_contact.contact_id", "email.address"])
    .where("account_contact.account_id", "=", accountId)
    .orderBy("email.address")
    .execute();
  const required = await isCommunicationRequired(database, identifier);
  const language = await accountLanguage(server, { accountId });
  let sent = 0;
  try {
    for (const { contact_id: contactId, address } of contacts) {
      if (exceptContactIds.includes(contactId)) continue;
      if (!(await isCommunicationEnabled(database, { accountId, identifier, type: "contact", contactId }))) continue;
      const ticket = required
        ? {}
        : { disablingTicket: sealCommunicationDisabling(server, { accountId, identifier, contactId, now }) };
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
 * The Communications in an account's bell in an Application, newest first, each with when it was read (null: unread).
 *
 * @example
 * const communications = await listApplicationCommunications(database, { accountId, applicationId });
 */
export async function listApplicationCommunications(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId }: { accountId: string; applicationId: string },
): Promise<ApplicationCommunication[]> {
  const rows = await database
    .selectFrom("application_communication")
    .innerJoin("communication", "communication.id", "application_communication.communication_id")
    .leftJoin(
      "application_communication_read",
      "application_communication_read.application_communication_id",
      "application_communication.id",
    )
    .select([
      "application_communication.id",
      "communication.identifier",
      "application_communication.created_at",
      "application_communication_read.read_at",
    ])
    .where("application_communication.account_id", "=", accountId)
    .where("application_communication.application_id", "=", applicationId)
    .orderBy("application_communication.created_at", "desc")
    .orderBy("application_communication.id", "desc")
    .execute();
  return rows.map(({ id, identifier, created_at, read_at }) => ({
    id,
    identifier,
    createdAt: created_at,
    readAt: read_at,
  }));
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
    .values({ application_communication_id: applicationCommunicationId, read_at: new Date(now) })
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
): Promise<ApplicationCommunicationDeletion> {
  if (!(await owned(database, accountId, applicationCommunicationId))) return { deleted: false, reason: "none" };
  await database.deleteFrom("application_communication").where("id", "=", applicationCommunicationId).execute();
  return { deleted: true };
}
