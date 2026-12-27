import { createHmac } from "node:crypto";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import {
  AUTHENTICATION_CODE_LIFETIME_SECONDS,
  AUTHENTICATION_CODE_RESEND_SECONDS,
} from "@sharadox/account-web-library/authentication-code-timing";
import type {
  AuthenticationChoice,
  AuthenticationChoices,
  AuthenticationSubject,
  AuthenticationView,
  ResolvedChoice,
} from "@sharadox/account-web-library/authentication-choice/type";
import { listAuthenticationMethods } from "@sharadox/account-web-library/authentication-method";
import { sealAuthentication } from "@sharadox/account-web-library/authentication-state";
import type { AuthenticationState } from "@sharadox/account-web-library/authentication-state/type";
import { hintEmail } from "@sharadox/account-web-library/email-hint";
import { identifierKey } from "@sharadox/account-web-library/identifier";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";
import { readEveryPage } from "@sharadox/account-web-library/page";

/** Common providers, for an unknown Identifier's made-up Email. */
const DECOY_DOMAINS = ["gmail.com", "outlook.com", "icloud.com", "proton.me", "yahoo.com", "hotmail.com"];

const keyed = (server: AccountServer, purpose: string, text: string) =>
  createHmac("sha256", deriveSecret(server.secret, purpose)).update(text).digest();

/**
 * The key an unknown Identifier's made-up method is known by (the same for every Authentication with that
 * Identifier, so its hint and its limits stay the same).
 *
 * @example
 * const key = decoyKey(server, "nobody");
 */
export function decoyKey(server: AccountServer, identifier: string): string {
  return keyed(server, "authentication-decoy", identifierKey(identifier)).toString("base64url");
}

/**
 * What the page offers for an Authentication, resolved on the server:
 * - by Email, before it is proven: that Email alone, to prove, whether or not an account has it;
 * - by a passkey, before it is proven: one passkey method, any passkey of the relying party (it names the account);
 * - by an Identifier nobody has: one made-up Email, hinted like a real one and the same every time (sending to it
 *   answers like a real send and sends nothing; it never proves), so an Identifier's methods can't be learned and
 *   an unknown Identifier looks like a known one;
 * - once the account is known: its Required methods, all to prove (with the identifying Email when an Email
 *   identified it, or the passkey when a passkey did), or, with none Required, all its methods to prove any one.
 *   Hinted until signed in.
 *
 * @example
 * const { step, rule, choices } = await authenticationChoices(server, state);
 */
export async function authenticationChoices(
  server: AccountServer,
  state: AuthenticationState,
): Promise<AuthenticationChoices> {
  const reference = (subject: string) =>
    keyed(server, "authentication-reference", `${state.nonce}:${subject}`).toString("base64url").slice(0, 22);
  const timed = (choice: Omit<ResolvedChoice, "sentAt" | "expiresAt" | "resendAt">): ResolvedChoice => {
    const sentAt = state.sent[choice.reference];
    if (sentAt === undefined) return choice;
    return {
      ...choice,
      sentAt: new Date(sentAt),
      expiresAt: new Date(sentAt + AUTHENTICATION_CODE_LIFETIME_SECONDS * 1000),
      resendAt: new Date(sentAt + AUTHENTICATION_CODE_RESEND_SECONDS * 1000),
    };
  };
  const { identification } = state;
  if (state.accountId === null) {
    if (identification.type === "email") {
      const subject: AuthenticationSubject = { type: "identifying-email", address: identification.address };
      const proven = state.emailContactId !== undefined;
      return {
        step: proven ? "create-account" : "methods",
        rule: "all",
        choices: [
          timed({
            reference: reference(`email:${identification.address}`),
            type: "email",
            hint: identification.address,
            required: true,
            proven,
            subject,
          }),
        ],
      };
    }
    if (identification.type === "passkey")
      return {
        step: "methods",
        rule: "all",
        choices: [
          {
            reference: reference("passkey"),
            type: "passkey",
            hint: "",
            required: true,
            proven: false,
            subject: { type: "discoverable-passkey" },
          },
        ],
      };
    const key = decoyKey(server, (identification as { value: string }).value);
    // The same work as for a real account, so the answer takes as long.
    await listAuthenticationMethods(server.database, {
      keyring: server.keyring,
      accountId: "00000000-0000-7000-8000-000000000000",
    });
    const bytes = keyed(server, "authentication-decoy-hint", key);
    const made = `${String.fromCharCode(97 + (bytes[0]! % 26))}x@${DECOY_DOMAINS[bytes[1]! % DECOY_DOMAINS.length]}`;
    return {
      step: "methods",
      rule: "any",
      choices: [
        timed({
          reference: reference(`decoy:${key}`),
          type: "email",
          hint: hintEmail(made),
          required: false,
          proven: false,
          subject: { type: "decoy", key },
        }),
      ],
    };
  }
  // Every method at once: confirming it's you lists them all.
  const { accountId } = state;
  const methods = await readEveryPage((page) =>
    listAuthenticationMethods(server.database, { keyring: server.keyring, accountId, ...page }),
  );
  const signedIn = state.purpose === "action";
  const identifying = identification.type === "email" ? identification.address : undefined;
  const identifyingPasskey = identification.type === "passkey" ? identification.authenticationMethodId : undefined;
  const choices = methods.map((method) => {
    const isIdentifying =
      (method.type === "email" && method.address === identifying) ||
      (method.type === "passkey" && method.id === identifyingPasskey);
    return timed({
      reference: reference(isIdentifying && method.type === "email" ? `email:${method.address}` : method.id),
      type: method.type,
      hint: method.type === "email" ? (signedIn ? method.address : hintEmail(method.address)) : "",
      required: method.required || isIdentifying,
      proven: state.proven.includes(method.id),
      subject: { type: "method", method },
    });
  });
  const required = choices.filter((choice) => choice.required);
  const rule = required.length > 0 ? "all" : "any";
  const listed = rule === "all" ? required : choices;
  const complete = rule === "all" ? listed.every((choice) => choice.proven) : listed.some((choice) => choice.proven);
  return { step: complete ? "complete" : "methods", rule, choices: listed };
}

/**
 * What the page shows for an Authentication, with a fresh ticket carrying its state.
 *
 * @example
 * return Response.json(await authenticationView(server, state));
 */
export async function authenticationView(
  server: AccountServer,
  state: AuthenticationState,
  now = Date.now(),
): Promise<AuthenticationView> {
  const { step, rule, choices } = await authenticationChoices(server, state);
  return {
    ticket: sealAuthentication(server, state, now),
    step,
    rule,
    methods: choices.map((choice) => {
      const shown: Partial<ResolvedChoice> = { ...choice };
      delete shown.subject;
      return shown as AuthenticationChoice;
    }),
  };
}
