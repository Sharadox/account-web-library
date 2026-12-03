import type {
  AuthorizationAnswer,
  AuthorizationDecision,
  AuthorizationSituation,
} from "@sharadox/account-web-library/authorization-decision/type";
import type { AuthorizationRequest } from "@sharadox/account-web-library/authorization-request/type";

/**
 * What to do with a client's request, given who is signed in on the browser: let them through (`grant`), or first
 * have them sign in, pick an account, or agree (`consent`: always for anyone else's program, never remembered from
 * an earlier request). A client that asked for nothing to be shown is told what would have been needed.
 *
 * @example
 * const decision = decideAuthorization(request, { accounts: session.accounts, currentId });
 */
export function decideAuthorization(
  request: AuthorizationRequest,
  { accounts, currentId, chosenId, startedAt, approved = false, now = Date.now() }: AuthorizationSituation,
): AuthorizationDecision {
  const silent = request.prompt.includes("none");
  const chosen = accounts.find(({ accountId }) => accountId === chosenId);
  if (request.prompt.includes("select_account") && accounts.length > 0 && !chosen) return { step: "select-account" };
  const account = chosen ?? accounts.find(({ accountId }) => accountId === currentId) ?? accounts.at(-1);
  const signedInAt = account?.signedInAt.getTime() ?? 0;
  const madeForThis = startedAt !== undefined && signedInAt >= startedAt;
  const tooOld = request.maximumAgeSeconds !== null && now - signedInAt > request.maximumAgeSeconds * 1000;
  if (!account || ((request.prompt.includes("login") || tooOld) && !madeForThis))
    return silent ? { step: "refuse", error: "login_required" } : { step: "sign-in" };
  const mustAsk = !request.client.trusted || request.prompt.includes("consent");
  if (mustAsk && silent) return { step: "refuse", error: "consent_required" };
  return { step: mustAsk && !approved ? "consent" : "grant", account };
}

/**
 * The address that takes the answer back to the client: the code, or the error, with its `state` and who answers
 * (`iss`).
 *
 * @example
 * redirect(authorizationAnswer({ address: request.redirectAddress, state: request.state, issuer, code }));
 */
export function authorizationAnswer({ address, state, issuer, ...result }: AuthorizationAnswer): string {
  const answer = new URL(address);
  if ("code" in result) answer.searchParams.set("code", result.code);
  else answer.searchParams.set("error", result.error);
  if (state !== null) answer.searchParams.set("state", state);
  answer.searchParams.set("iss", issuer);
  return answer.href;
}
