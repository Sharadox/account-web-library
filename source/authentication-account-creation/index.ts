import { createAccount } from "@sharadox/account-web-library/account-creation";
import { serverApplicationId } from "@sharadox/account-web-library/account-application";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { createAccess } from "@sharadox/account-web-library/access-creation";
import type { AuthenticationAccountCreation } from "@sharadox/account-web-library/authentication-account-creation/type";
import { openAuthentication } from "@sharadox/account-web-library/authentication-state";
import { signInExpiry } from "@sharadox/account-web-library/sign-in-expiry";
import type { AuthenticationState } from "@sharadox/account-web-library/authentication-state/type";
import { identifierAvailability } from "@sharadox/account-web-library/identifier-availability";
import type { IdentifierAvailability } from "@sharadox/account-web-library/identifier-availability/type";

/** The proven Contact of an Authentication that leads to Create Account, if it does. */
const creating = (state: AuthenticationState | undefined) =>
  state?.purpose === "sign-in" && state.accountId === null ? state.emailContactId : undefined;

/**
 * Whether an Identifier can be taken by the person creating an account (their proven Email counts as theirs for
 * Identifiers held by their own Punishment), for the form's live answer.
 *
 * @example
 * const availability = await authenticationIdentifierAvailability(server, { ticket, value: "ana" });
 */
export async function authenticationIdentifierAvailability(
  server: AccountServer,
  { ticket, value, now = Date.now() }: { ticket: string; value: string; now?: number },
): Promise<IdentifierAvailability | { available: false; reason: "ticket" }> {
  const contactId = creating(openAuthentication(server, ticket, now));
  if (!contactId) return { available: false, reason: "ticket" };
  return identifierAvailability(server.database, { value, contactIds: [contactId], now });
}

/**
 * Creates the account at the end of an Authentication by an Email that had none, only now that a valid Name and
 * Identifier are given (nothing was stored before): the Email becomes its Contact and Contact Authentication
 * Method, it joins the server's Application's Index Authorization Group, and it is signed in (a new Access for the server's Application, never expiring or for 30 days when
 * `deleteAfterThirtyDays`).
 *
 * @example
 * const result = await createAccountFromAuthentication(server, { ticket, name: "Ana", identifier: "ana" });
 */
export async function createAccountFromAuthentication(
  server: AccountServer,
  {
    ticket,
    name,
    identifier,
    deleteAfterThirtyDays = false,
    now = Date.now(),
  }: { ticket: string; name: string; identifier: string; deleteAfterThirtyDays?: boolean; now?: number },
): Promise<AuthenticationAccountCreation> {
  const state = openAuthentication(server, ticket, now);
  if (!state) return { status: "refused", reason: "ticket" };
  const contactId = creating(state);
  if (!contactId) return { status: "refused", reason: "incomplete" };
  const created = await createAccount(server.database, {
    name,
    identifier,
    contactId,
    applicationIdentifier: server.application.identifier,
    now,
  });
  if (!created.created) return { status: "refused", reason: created.reason };
  const expiresAt = signInExpiry({ deleteAfterThirtyDays, now });
  const { accessId, token } = await createAccess(server.database, {
    accountId: created.accountId,
    applicationId: await serverApplicationId(server),
    expiresAt,
    authenticatedAt: new Date(now),
    now,
  });
  return { status: "created", accountId: created.accountId, accessId, token, expiresAt };
}
