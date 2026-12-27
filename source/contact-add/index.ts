import { decryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { accountLanguage } from "@sharadox/account-web-library/account-language";
import { communicate } from "@sharadox/account-web-library/communication";
import { verifyAuthenticationCode } from "@sharadox/account-web-library/authentication-code";
import { sendAuthenticationCode } from "@sharadox/account-web-library/authentication-code-send";
import type {
  ContactAddConfirm,
  ContactAddRequest,
  ContactAddRequestResult,
  ContactAddResult,
} from "@sharadox/account-web-library/contact-add/type";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { limitVerification } from "@sharadox/account-web-library/verification-limit";

/**
 * Starts adding an Email to an account: an Authentication Code to it (see `sendAuthenticationCode`), in the account's
 * language. Whether the Email belongs to another account is told only once its code is proven.
 *
 * @example
 * const result = await requestContactAdd(server, { accountId, address, clientAddress, solution });
 * if (result.status === "sent") after(result.deliver);
 */
export async function requestContactAdd(
  server: AccountServer,
  { accountId, address, clientAddress, solution, now = Date.now() }: ContactAddRequest,
): Promise<ContactAddRequestResult> {
  let contact;
  try {
    contact = await findOrCreateEmailContact(server.database, server.keyring, address);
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
 * const result = await confirmContactAdd(server, { accountId, contactId, code, clientAddress });
 * if (result.added) after(result.deliver);
 */
export async function confirmContactAdd(
  server: AccountServer,
  { accountId, contactId, code, required = false, clientAddress, now = Date.now() }: ContactAddConfirm,
): Promise<ContactAddResult> {
  const limit = await limitVerification(server, { clientAddress, now });
  if (!limit.allowed) return { added: false, reason: "rate-limit", retryAfterSeconds: limit.retryAfterSeconds };
  const verification = await verifyAuthenticationCode(server.database, { contactId, code, secret: server.secret, now });
  if (!verification.valid) return { added: false, reason: verification.reason };
  const link = await linkContact(server.database, { accountId, contactId, required });
  if (!link.linked) return { added: false, reason: "taken" };
  const added = await server.database
    .selectFrom("email")
    .select("address_ciphertext")
    .where("contact_id", "=", contactId)
    .executeTakeFirstOrThrow();
  const address = await decryptEmailAddress(server.keyring, added.address_ciphertext);
  return {
    added: true,
    authenticationMethodId: link.authenticationMethodId,
    deliver: async () => {
      await communicate(server, {
        accountId,
        content: { type: "contact-added", address },
        exceptContactIds: [contactId],
        now,
      });
    },
  };
}
