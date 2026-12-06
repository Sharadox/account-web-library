import { addressGroup } from "@sharadox/protection-web-library/address-group";
import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import { redeemSolution } from "@sharadox/protection-web-library/solution-redemption";
import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import { spendFromCap } from "@sharadox/protection-web-library/spending-cap";
import { accountLimits } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { AUTHENTICATION_CODE_RESEND_SECONDS } from "@sharadox/account-web-library/authentication-code-timing";
import { createAuthenticationCode } from "@sharadox/account-web-library/authentication-code";
import type {
  AuthenticationCodeSending,
  AuthenticationCodeSendingResult,
  CodeSendingLimit,
  CodeSendingRefusal,
} from "@sharadox/account-web-library/authentication-code-sending/type";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";

/**
 * Takes one code's sending from every allowance, or none if any is used up: one code a minute to a subject (a
 * Contact, or a decoy's key: see `requestAuthenticationCode`), and the server's limits per Contact, per address
 * group (an IPv6 /64 is one visitor) and for everyone.
 *
 * @example
 * const limit = await limitCodeSending(server, { subjectKey: contactId, clientAddress });
 */
export async function limitCodeSending(
  server: AccountServer,
  { subjectKey, clientAddress, now = Date.now() }: { subjectKey: string; clientAddress: string; now?: number },
): Promise<CodeSendingLimit> {
  const limits = accountLimits(server);
  const resend = `resend:${subjectKey}`;
  const rate = await limitRate(
    server.database,
    [
      { key: resend, rule: { capacity: 1, refillPerSecond: 1 / AUTHENTICATION_CODE_RESEND_SECONDS } },
      { key: `contact:${subjectKey}`, rule: limits.perContact },
      { key: `address:${addressGroup(clientAddress)}`, rule: limits.perAddress },
      { key: "global:authentication-code", rule: limits.global },
    ],
    { secret: deriveSecret(server.secret, "rate-limit"), now },
  );
  if (rate.allowed) return { allowed: true };
  const onlyResend = rate.blockedBy.length === 1 && rate.blockedBy[0] === resend;
  return { allowed: false, reason: onlyResend ? "too-soon" : "rate-limit", retryAfterSeconds: rate.retryAfterSeconds };
}

/**
 * The checks before any code is sent, each cheaper than what it protects: a single-use proof of work, then
 * `limitCodeSending`. Answers a refusal, or undefined to go ahead.
 *
 * @example
 * const refusal = await checkCodeSending(server, { subjectKey, clientAddress, solution });
 */
export async function checkCodeSending(
  server: AccountServer,
  {
    subjectKey,
    clientAddress,
    solution,
    now = Date.now(),
  }: { subjectKey: string; clientAddress: string; solution: Solution; now?: number },
): Promise<CodeSendingRefusal | undefined> {
  const proof = await redeemSolution(server.database, solution, {
    secret: deriveSecret(server.secret, "proof-of-work"),
    now,
  });
  if (!proof.valid) return { status: "refused", reason: "proof" };
  const limit = await limitCodeSending(server, { subjectKey, clientAddress, now });
  if (limit.allowed) return undefined;
  const { reason, retryAfterSeconds } = limit;
  return { status: "refused", reason, retryAfterSeconds, resendAt: new Date(now + retryAfterSeconds * 1000) };
}

/**
 * Sends an Authentication Code to a Contact, only when asked (never automatically): `checkCodeSending`, then the
 * daily Email cap (past it, sending pauses: it never spends), then a new code (replacing any before it), sent by
 * `deliver` after answering. Answers when the code expires and when another may be sent, for the page's countdowns.
 *
 * @example
 * const result = await sendAuthenticationCode(server, { contactId, address, language, clientAddress, solution });
 * if (result.status === "sent") after(result.deliver);
 */
export async function sendAuthenticationCode(
  server: AccountServer,
  { contactId, address, language, clientAddress, solution, now = Date.now() }: AuthenticationCodeSending,
): Promise<AuthenticationCodeSendingResult> {
  const refusal = await checkCodeSending(server, { subjectKey: contactId, clientAddress, solution, now });
  if (refusal) return refusal;
  const cap = await spendFromCap(
    server.database,
    { name: "email-send", limit: accountLimits(server).dailyEmails, period: "day" },
    { now },
  );
  if (!cap.allowed) return { status: "refused", reason: "unavailable" };
  const { code, expiresAt } = await createAuthenticationCode(server.database, {
    contactId,
    secret: server.secret,
    now,
  });
  return {
    status: "sent",
    expiresAt,
    resendAt: new Date(now + AUTHENTICATION_CODE_RESEND_SECONDS * 1000),
    deliver: () => server.emailChannel.send({ address, code, language, expiresAt }),
  };
}
