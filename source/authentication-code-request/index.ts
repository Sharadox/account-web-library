import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import {
  AUTHENTICATION_CODE_LIFETIME_SECONDS,
  AUTHENTICATION_CODE_RESEND_SECONDS,
} from "@sharadox/account-web-library/authentication-code-timing";
import { checkCodeSend, sendAuthenticationCode } from "@sharadox/account-web-library/authentication-code-send";
import { authenticationChoices, authenticationView } from "@sharadox/account-web-library/authentication-choice";
import type {
  AuthenticationCodeRequest,
  AuthenticationCodeRequestResult,
} from "@sharadox/account-web-library/authentication-code-request/type";
import { openAuthentication } from "@sharadox/account-web-library/authentication-state";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";

/**
 * Sends a code for one method of an Authentication, only because the person pressed its button (see
 * `sendAuthenticationCode` for the checks and countdowns). An unknown Identifier's made-up method goes through the
 * same proof of work and limits and answers the same, but nothing is sent.
 *
 * @example
 * const result = await requestAuthenticationCode(server, { ticket, reference, language, clientAddress, solution });
 * if (result.status === "sent") after(result.deliver);
 */
export async function requestAuthenticationCode(
  server: AccountServer,
  { ticket, reference, language, clientAddress, solution, now = Date.now() }: AuthenticationCodeRequest,
): Promise<AuthenticationCodeRequestResult> {
  const state = openAuthentication(server, ticket, now);
  if (!state) return { status: "refused", reason: "ticket" };
  const { choices } = await authenticationChoices(server, state);
  const choice = choices.find((candidate) => candidate.reference === reference);
  const { subject } = choice ?? {};
  if (
    !subject ||
    subject.type === "discoverable-passkey" ||
    (subject.type === "method" && subject.method.type !== "email")
  )
    return { status: "refused", reason: "method" };
  let sent;
  if (subject.type === "decoy") {
    const refusal = await checkCodeSend(server, {
      subjectKey: `decoy:${subject.key}`,
      clientAddress,
      solution,
      now,
    });
    sent = refusal ?? {
      status: "sent" as const,
      expiresAt: new Date(now + AUTHENTICATION_CODE_LIFETIME_SECONDS * 1000),
      resendAt: new Date(now + AUTHENTICATION_CODE_RESEND_SECONDS * 1000),
      deliver: async () => {},
    };
  } else {
    const contact =
      subject.type === "identifying-email"
        ? await findOrCreateEmailContact(server.database, server.keyring, subject.address)
        : {
            contactId: (subject.method as { contactId: string }).contactId,
            address: (subject.method as { address: string }).address,
          };
    sent = await sendAuthenticationCode(server, { ...contact, language, clientAddress, solution, now });
  }
  if (sent.status !== "sent") return sent;
  const view = await authenticationView(server, { ...state, sent: { ...state.sent, [reference]: now } }, now);
  return { ...sent, view };
}
