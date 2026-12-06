import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { accountLanguage } from "@sharadox/account-web-library/account-language";
import {
  CONTACT_ADDED_COMMUNICATION,
  isCommunicationEnabled,
} from "@sharadox/account-web-library/communication-disabled";
import { verifyAuthenticationCode } from "@sharadox/account-web-library/authentication-code";
import { sendAuthenticationCode } from "@sharadox/account-web-library/authentication-code-sending";
import type {
  ContactAdditionConfirmation,
  ContactAdditionRequest,
  ContactAdditionRequestResult,
  ContactAdditionResult,
} from "@sharadox/account-web-library/contact-addition/type";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { limitVerification } from "@sharadox/account-web-library/verification-limit";

/**
 * Starts adding an Email to an account: an Authentication Code to it (see `sendAuthenticationCode`), in the account's
 * language. Whether the Email belongs to another account is told only once its code is proven.
 *
 * @example
 * const result = await requestContactAddition(server, { accountId, address, clientAddress, solution });
 * if (result.status === "sent") after(result.deliver);
 */
export async function requestContactAddition(
  server: AccountServer,
  { accountId, address, clientAddress, solution, now = Date.now() }: ContactAdditionRequest,
): Promise<ContactAdditionRequestResult> {
  let contact;
  try {
    contact = await findOrCreateEmailContact(server.database, address);
  } catch {
    return { status: "refused", reason: "address" };
  }
  const owner = await server.database
    .selectFrom("account_contact")
    .select("account_id")
    .where("contact_id", "=", contact.contactId)
    .executeTakeFirst();
  if (owner?.account_id === accountId) return { status: "refused", reason: "already" };
  const sent = await sendAuthenticationCode(server, {
    contactId: contact.contactId,
    address: contact.address,
    language: await accountLanguage(server, { accountId }),
    clientAddress,
    solution,
    now,
  });
  return sent.status === "sent" ? { ...sent, contactId: contact.contactId } : sent;
}

/**
 * Adds the Email once its code is proven, as a Contact Authentication Method (Required if asked); `deliver` then
 * tells the account's other Emails ("contact-added", a required Communication), in the account's language.
 *
 * @example
 * const result = await confirmContactAddition(server, { accountId, contactId, code, clientAddress });
 * if (result.added) after(result.deliver);
 */
export async function confirmContactAddition(
  server: AccountServer,
  { accountId, contactId, code, required = false, clientAddress, now = Date.now() }: ContactAdditionConfirmation,
): Promise<ContactAdditionResult> {
  const limit = await limitVerification(server, { clientAddress, now });
  if (!limit.allowed) return { added: false, reason: "rate-limit", retryAfterSeconds: limit.retryAfterSeconds };
  const verification = await verifyAuthenticationCode(server.database, { contactId, code, secret: server.secret, now });
  if (!verification.valid) return { added: false, reason: verification.reason };
  const others = await server.database
    .selectFrom("account_contact")
    .innerJoin("email", "email.contact_id", "account_contact.contact_id")
    .select("email.address")
    .where("account_contact.account_id", "=", accountId)
    .execute();
  const link = await linkContact(server.database, { accountId, contactId, required });
  if (!link.linked) return { added: false, reason: "taken" };
  const added = await server.database
    .selectFrom("email")
    .select("address")
    .where("contact_id", "=", contactId)
    .executeTakeFirstOrThrow();
  const enabled = await isCommunicationEnabled(server.database, {
    accountId,
    identifier: CONTACT_ADDED_COMMUNICATION,
  });
  const language = await accountLanguage(server, { accountId });
  return {
    added: true,
    authenticationMethodId: link.authenticationMethodId,
    deliver: async () => {
      if (!enabled) return;
      for (const { address } of others)
        await server.emailChannel.notify({
          address,
          language,
          notice: { kind: "contact-added", address: added.address },
        });
    },
  };
}
