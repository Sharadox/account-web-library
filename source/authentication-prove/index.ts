import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import {
  AUTHENTICATION_CODE_ATTEMPTS,
  AUTHENTICATION_CODE_LIFETIME_SECONDS,
} from "@sharadox/account-web-library/authentication-code-timing";
import { verifyAuthenticationCode } from "@sharadox/account-web-library/authentication-code";
import { authenticationChoices, authenticationView } from "@sharadox/account-web-library/authentication-choice";
import type {
  AuthenticationProof,
  AuthenticationProofResult,
} from "@sharadox/account-web-library/authentication-prove/type";
import { openAuthentication } from "@sharadox/account-web-library/authentication-state";
import type { AuthenticationState } from "@sharadox/account-web-library/authentication-state/type";
import { verifyAuthenticatorApplication } from "@sharadox/account-web-library/authenticator-application-verify";
import { findEmailContact } from "@sharadox/account-web-library/email-contact";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";
import { limitVerification } from "@sharadox/account-web-library/verification-limit";
import { checkProofOfWork } from "@sharadox/account-web-library/proof-of-work-check";
import { verifyPasskeyAuthentication } from "@sharadox/account-web-library/passkey-authentication-verify";

/**
 * Proves one method of an Authentication with its code (an Email's or an Authenticator Application's) or, for a
 * passkey, its answer (`response`; a known account's passkey must be that very passkey, Sign In With a Passkey's any
 * passkey, whose account it makes known, as an identifying Email does; any refusal is `incorrect`), after the
 * page's single-use proof of work (refused `proof` when it is missing, invalid or reused) and the address group's
 * limit on typed codes. An Email
 * that identified the account, once proven, makes the account known (its other Required methods follow) or, without
 * an account, leads to Create Account. An unknown Identifier's made-up method never proves: it answers `incorrect`
 * while a "sent" code would still work, five times, then `none`, like a real one.
 *
 * @example
 * const result = await proveAuthenticationMethod(server, { ticket, reference, code, clientAddress, solution });
 */
export async function proveAuthenticationMethod(
  server: AccountServer,
  { ticket, reference, code = "", response, clientAddress, solution, now = Date.now() }: AuthenticationProof,
): Promise<AuthenticationProofResult> {
  if (!(await checkProofOfWork(server, { solution, now }))) return { status: "refused", reason: "proof" };
  const state = openAuthentication(server, ticket, now);
  if (!state) return { status: "refused", reason: "ticket" };
  const { choices } = await authenticationChoices(server, state);
  const choice = choices.find((candidate) => candidate.reference === reference);
  if (!choice || (choice.type === "passkey" && !server.relyingParty)) return { status: "refused", reason: "method" };
  const limit = await limitVerification(server, { clientAddress, now });
  if (!limit.allowed) return { status: "refused", reason: "rate-limit", retryAfterSeconds: limit.retryAfterSeconds };
  const { subject } = choice;
  let next: AuthenticationState;
  if (choice.type === "passkey") {
    const proof = await verifyPasskeyAuthentication(server, { relyingParty: server.relyingParty!, response, now });
    if (!proof.verified) return { status: "refused", reason: "incorrect" };
    if (subject.type === "discoverable-passkey")
      next = {
        ...state,
        identification: { type: "passkey", authenticationMethodId: proof.authenticationMethodId },
        accountId: proof.accountId,
        proven: [proof.authenticationMethodId],
      };
    else if ((subject as { method: { id: string } }).method.id === proof.authenticationMethodId)
      next = { ...state, proven: [...state.proven, proof.authenticationMethodId] };
    else return { status: "refused", reason: "incorrect" };
    return { status: "proven", view: await authenticationView(server, next, now), accountId: proof.accountId };
  }
  if (subject.type === "decoy") {
    const sentAt = state.sent[reference];
    if (sentAt === undefined || sentAt + AUTHENTICATION_CODE_LIFETIME_SECONDS * 1000 <= now)
      return { status: "refused", reason: "none" };
    const attempt = await limitRate(
      server.database,
      [
        {
          key: `decoy-attempt:${subject.key}`,
          rule: {
            capacity: AUTHENTICATION_CODE_ATTEMPTS,
            refillPerSecond: AUTHENTICATION_CODE_ATTEMPTS / AUTHENTICATION_CODE_LIFETIME_SECONDS,
          },
        },
      ],
      { secret: deriveSecret(server.secret, "rate-limit"), now },
    );
    return { status: "refused", reason: attempt.allowed ? "incorrect" : "none" };
  } else if (subject.type === "identifying-email") {
    const contact = await findEmailContact(server.database, server.keyring, subject.address);
    if (!contact) return { status: "refused", reason: "none" };
    const verification = await verifyAuthenticationCode(server.database, {
      contactId: contact.contactId,
      code,
      secret: server.secret,
      now,
    });
    if (!verification.valid) return { status: "refused", reason: verification.reason };
    next = { ...state, emailContactId: contact.contactId, accountId: contact.accountId };
    if (contact.accountId !== null) {
      const method = await server.database
        .selectFrom("contact_authentication_method")
        .innerJoin("account_contact", "account_contact.id", "contact_authentication_method.account_contact_id")
        .select("contact_authentication_method.authentication_method_id")
        .where("account_contact.contact_id", "=", contact.contactId)
        .executeTakeFirstOrThrow();
      next.proven = [...state.proven, method.authentication_method_id];
    }
  } else {
    // Only a passkey's choice (handled above) has Sign In With a Passkey's subject.
    const { method } = subject as Extract<typeof subject, { type: "method" }>;
    if (method.type === "email") {
      const verification = await verifyAuthenticationCode(server.database, {
        contactId: method.contactId,
        code,
        secret: server.secret,
        now,
      });
      if (!verification.valid) return { status: "refused", reason: verification.reason };
    } else if (
      !(
        await verifyAuthenticatorApplication(server, {
          accountId: state.accountId!,
          authenticationMethodId: method.id,
          code,
          now,
        })
      ).valid
    )
      return { status: "refused", reason: "incorrect" };
    next = { ...state, proven: [...state.proven, method.id] };
  }
  return { status: "proven", view: await authenticationView(server, next, now) };
}
