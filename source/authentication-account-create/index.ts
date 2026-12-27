import { setAccountLanguage } from "@sharadox/account-web-library/account-language";
import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import { recordActivity } from "@sharadox/account-web-library/account-activity";
import { createAccount } from "@sharadox/account-web-library/account-create";
import { serverApplicationId } from "@sharadox/account-web-library/account-application";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { createAccess } from "@sharadox/account-web-library/access-create";
import type { AuthenticationAccountCreate } from "@sharadox/account-web-library/authentication-account-create/type";
import { openAuthentication } from "@sharadox/account-web-library/authentication-state";
import { signInExpiry } from "@sharadox/account-web-library/sign-in-expiry";
import type { AuthenticationState } from "@sharadox/account-web-library/authentication-state/type";
import { identifierAvailability } from "@sharadox/account-web-library/identifier-availability";
import type { IdentifierAvailability } from "@sharadox/account-web-library/identifier-availability/type";
import { checkProofOfWork } from "@sharadox/account-web-library/proof-of-work-check";

/** The proven Contact of an Authentication that leads to Create Account, if it does. */
const creating = (state: AuthenticationState | undefined) =>
  state?.purpose === "sign-in" && state.accountId === null ? state.emailContactId : undefined;

/**
 * Whether an Identifier can be taken by the person creating an account (their proven Email counts as theirs for
 * Identifiers held by their own Punishment), for the form's live answer. Each check spends one of the page's
 * proof-of-work solutions (refused `proof` when it is missing, invalid or reused).
 *
 * @example
 * const availability = await authenticationIdentifierAvailability(server, { ticket, value: "ana", solution });
 */
export async function authenticationIdentifierAvailability(
  server: AccountServer,
  { ticket, value, solution, now = Date.now() }: { ticket: string; value: string; solution: Solution; now?: number },
): Promise<IdentifierAvailability | { available: false; reason: "proof" | "ticket" }> {
  if (!(await checkProofOfWork(server, { solution, now }))) return { available: false, reason: "proof" };
  const contactId = creating(openAuthentication(server, ticket, now));
  if (!contactId) return { available: false, reason: "ticket" };
  return identifierAvailability(server.database, { keyring: server.keyring, value, contactIds: [contactId], now });
}

/**
 * Creates the account at the end of an Authentication by an Email that had none, only now that a valid Name and
 * Identifier are given (nothing was stored before): the Email becomes its Contact and Contact Authentication
 * Method, it joins the server's Application's Index Role, it keeps the language the person was using
 * (`language`, when the Application speaks it), and it is signed in (a new Access for the server's Application, never expiring or for 30 days when
 * `deleteAfterThirtyDays`). Like every Authentication step, it first spends the page's single-use proof of work
 * (refused `proof` when it is missing, invalid or reused).
 *
 * @example
 * const result = await createAccountFromAuthentication(server, { ticket, name: "Ana", identifier: "ana", solution, language: "pt" });
 */
export async function createAccountFromAuthentication(
  server: AccountServer,
  {
    ticket,
    name,
    identifier,
    solution,
    deleteAfterThirtyDays = false,
    language,
    now = Date.now(),
  }: {
    ticket: string;
    name: string;
    identifier: string;
    /**
     * The language the person was using (BCP 47: the page's), kept as the account's when the server's Application
     * speaks it; without one, or with one it doesn't, the account is written to in English.
     */
    language?: string;
    /** The page's solved proof of work. */
    solution: Solution;
    deleteAfterThirtyDays?: boolean;
    now?: number;
  },
): Promise<AuthenticationAccountCreate> {
  if (!(await checkProofOfWork(server, { solution, now }))) return { status: "refused", reason: "proof" };
  const state = openAuthentication(server, ticket, now);
  if (!state) return { status: "refused", reason: "ticket" };
  const contactId = creating(state);
  if (!contactId) return { status: "refused", reason: "incomplete" };
  const created = await createAccount(server.database, {
    keyring: server.keyring,
    name,
    identifier,
    contactId,
    applicationIdentifier: server.application.identifier,
    now,
  });
  if (!created.created) return { status: "refused", reason: created.reason };
  const expiresAt = signInExpiry({ deleteAfterThirtyDays, now });
  const { accessId, token } = await createAccess(server.database, {
    type: "human",
    accountId: created.accountId,
    applicationId: await serverApplicationId(server),
    expiresAt,
    authenticatedAt: new Date(now),
    now,
  });
  await recordActivity(server.database, { accountId: created.accountId, now });
  if (language !== undefined) await setAccountLanguage(server, { accountId: created.accountId, language });
  return { status: "created", accountId: created.accountId, accessId, token, expiresAt };
}
