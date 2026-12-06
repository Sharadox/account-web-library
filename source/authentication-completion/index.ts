import { serverApplicationId } from "@sharadox/account-web-library/account-application";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { markAccessAuthenticated } from "@sharadox/account-web-library/access-authentication";
import { createAccess } from "@sharadox/account-web-library/access-creation";
import { authenticationChoices } from "@sharadox/account-web-library/authentication-choice";
import type { AuthenticationCompletion } from "@sharadox/account-web-library/authentication-completion/type";
import { openAuthentication } from "@sharadox/account-web-library/authentication-state";
import { signInExpiry } from "@sharadox/account-web-library/sign-in-expiry";

/**
 * Completes an Authentication once every method it needs is proven (checked again against the account's methods
 * now): Sign In creates an Access without specific Authorizations for the server's Application (never expiring, or for
 * 30 days when `deleteAfterThirtyDays`, the Authentication screen's checkbox); an Action's
 * Authentication marks its Access as authenticated (for 10 minutes). An Email without an account goes to Create
 * Account instead (`createAccountFromAuthentication`).
 *
 * @example
 * const result = await completeAuthentication(server, { ticket });
 * if (result.status === "signed-in") cookies().set("__Host-access", result.token, result.expiresAt ? { expires: result.expiresAt } : { maxAge: 400 * 86_400 });
 */
export async function completeAuthentication(
  server: AccountServer,
  {
    ticket,
    deleteAfterThirtyDays = false,
    now = Date.now(),
  }: { ticket: string; deleteAfterThirtyDays?: boolean; now?: number },
): Promise<AuthenticationCompletion> {
  const state = openAuthentication(server, ticket, now);
  if (!state) return { status: "refused", reason: "ticket" };
  const { step } = await authenticationChoices(server, state);
  if (step === "create-account") return { status: "refused", reason: "create-account" };
  if (step !== "complete") return { status: "refused", reason: "incomplete" };
  const accountId = state.accountId!;
  if (state.purpose === "action") {
    const access = await server.database
      .selectFrom("access")
      .select("id")
      .where("id", "=", state.accessId!)
      .where("account_id", "=", accountId)
      .executeTakeFirst();
    if (!access) return { status: "refused", reason: "ticket" };
    await markAccessAuthenticated(server.database, { accessId: access.id, now });
    return { status: "authenticated", accessId: access.id };
  }
  const expiresAt = signInExpiry({ deleteAfterThirtyDays, now });
  const { accessId, token } = await createAccess(server.database, {
    accountId,
    applicationId: await serverApplicationId(server),
    expiresAt,
    authenticatedAt: new Date(now),
    now,
  });
  return { status: "signed-in", accountId, accessId, token, expiresAt };
}
