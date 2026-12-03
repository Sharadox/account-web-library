import { randomBytes } from "node:crypto";
import { z } from "zod";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type {
  ApplicationAccess,
  ApplicationConfiguration,
  ApplicationRefresh,
  ApplicationSession,
  ApplicationSignInResult,
  PendingSignIn,
} from "@sharadox/account-web-library/application-sign-in/type";
import { codeChallenge } from "@sharadox/account-web-library/code-challenge";
import { createSignedToken, readSignedToken } from "@sharadox/account-web-library/signed-token";

const ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
const LOGOUT_EVENT = "http://schemas.openid.net/event/backchannel-logout";
/** How long a person has to come back. */
const PENDING_MILLISECONDS = 3_600_000;
const TIMEOUT_MILLISECONDS = 5_000;
/** How far two servers' clocks may differ. */
const CLOCK_SECONDS = 60;

const TOKENS = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
  id_token: z.string().min(1),
});
const IDENTITY = z.object({
  iss: z.string(),
  aud: z.string(),
  sub: z.string().min(1),
  exp: z.number(),
  iat: z.number(),
  nonce: z.string().optional(),
  sid: z.string().optional(),
  name: z.string().optional(),
  preferred_username: z.string().optional(),
});
const LOGOUT = z.object({
  iss: z.string(),
  aud: z.string(),
  sub: z.string().min(1),
  sid: z.string().min(1),
  exp: z.number(),
  iat: z.number(),
  nonce: z.undefined().optional(),
  events: z.looseObject({ [LOGOUT_EVENT]: z.object({}) }),
});
const KEYS = z.object({
  keys: z.array(z.object({ kid: z.string(), kty: z.string(), crv: z.string(), x: z.string(), y: z.string() })),
});
const ACCESS = z.discriminatedUnion("active", [
  z.object({ active: z.literal(false) }),
  z.object({
    active: z.literal(true),
    sub: z.string().min(1),
    owner: z.string().optional(),
    client_id: z.string().optional(),
    permissions: z.array(z.string()),
  }),
]);
const ERROR = z.object({ error: z.string() });
const REASONS = ["login_required", "consent_required", "access_denied"] as const;

const random = () => randomBytes(32).toString("base64url");

/** Only a path of the application's own; anything else goes to its first page. */
function ownPath(path: string): string {
  return /^\/(?![/\\])[^\\\p{Cc}]*$/u.test(path) ? path : "/";
}

function request(configuration: ApplicationConfiguration, path: string, init: RequestInit = {}): Promise<Response> {
  return (configuration.send ?? fetch)(`${configuration.issuer}${path}`, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
  });
}

/** Sends a signed form; the answer's status and body, or undefined when there is none to read. */
async function ask(configuration: ApplicationConfiguration, path: string, fields: Record<string, string>) {
  const { issuer, clientKey, privateKey } = configuration;
  const assertion = createSignedToken(
    { iss: clientKey, sub: clientKey, aud: issuer, exp: Math.floor(Date.now() / 1000) + 60, jti: uuidVersion7() },
    { privateKey, keyId: clientKey, type: "JWT" },
  );
  try {
    const response = await request(configuration, path, {
      method: "POST",
      body: new URLSearchParams({ ...fields, client_assertion_type: ASSERTION_TYPE, client_assertion: assertion }),
    });
    return { ok: response.ok, body: (await response.json()) as unknown };
  } catch {
    return undefined;
  }
}

/** A token's claims, when the account site signed it, for this application, and it is still good. */
async function readToken<Claims extends { iss: string; aud: string; exp: number; iat: number }>(
  configuration: ApplicationConfiguration,
  token: string,
  type: string,
  schema: z.ZodType<Claims>,
): Promise<Claims | undefined> {
  const { keys } = KEYS.parse(await (await request(configuration, "/api/oauth/keys")).json());
  const read = readSignedToken(token, (keyId) => keys.find(({ kid }) => kid === keyId));
  const claims = schema.safeParse(read?.claims);
  if (read?.header.typ !== type || !claims.success) return undefined;
  const seconds = Date.now() / 1000;
  const { iss, aud, exp, iat } = claims.data;
  return iss === configuration.issuer &&
    aud === configuration.clientKey &&
    exp > seconds - CLOCK_SECONDS &&
    iat < seconds + CLOCK_SECONDS
    ? claims.data
    : undefined;
}

/**
 * Starts signing a person in: send them to `address`, and keep `pending` for when they come back. With `prompt:
 * "none"` nothing is shown: they come back signed in, or with `login_required`.
 *
 * @example
 * const { address, pending } = startApplicationSignIn(configuration, { returnPath: "/jobs" });
 */
export function startApplicationSignIn(
  { issuer, clientKey, redirectAddress, scope }: ApplicationConfiguration,
  { returnPath, prompt }: { returnPath: string; prompt?: "none" | "login" | "select_account" },
): { address: string; pending: PendingSignIn } {
  const pending: PendingSignIn = {
    state: random(),
    nonce: random(),
    codeVerifier: random(),
    returnPath: ownPath(returnPath),
    startedAt: Date.now(),
  };
  const fields = new URLSearchParams({
    response_type: "code",
    client_id: clientKey,
    redirect_uri: redirectAddress,
    scope: scope.join(" "),
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: codeChallenge(pending.codeVerifier),
    code_challenge_method: "S256",
    ...(prompt ? { prompt } : {}),
  });
  return { address: `${issuer}/api/oauth/authorize?${fields}`, pending };
}

/**
 * Finishes it, with the fields the person came back with and what was kept: checks that the answer is to this
 * question and from the account site, then exchanges the code and checks who signed in.
 *
 * @example
 * const result = await finishApplicationSignIn(configuration, { fields: url.searchParams, pending });
 */
export async function finishApplicationSignIn(
  configuration: ApplicationConfiguration,
  { fields, pending }: { fields: URLSearchParams; pending: PendingSignIn },
): Promise<ApplicationSignInResult> {
  const refuse = (reason: Extract<ApplicationSignInResult, { signedIn: false }>["reason"]) =>
    ({ signedIn: false, reason }) as const;
  if (fields.get("state") !== pending.state || Date.now() - pending.startedAt > PENDING_MILLISECONDS)
    return refuse("state");
  if (fields.get("iss") !== configuration.issuer) return refuse("issuer");
  const code = fields.get("code");
  if (!code) return refuse(REASONS.find((reason) => reason === fields.get("error")) ?? "refused");
  const answer = await ask(configuration, "/api/oauth/token", {
    grant_type: "authorization_code",
    code,
    redirect_uri: configuration.redirectAddress,
    code_verifier: pending.codeVerifier,
  });
  if (answer && !answer.ok && ERROR.safeParse(answer.body).data?.error === "invalid_grant")
    return refuse("invalid_grant");
  const tokens = TOKENS.safeParse(answer?.ok ? answer.body : undefined);
  if (!tokens.success) return refuse("unavailable");
  let identity;
  try {
    identity = await readToken(configuration, tokens.data.id_token, "JWT", IDENTITY);
  } catch {
    return refuse("unavailable");
  }
  if (!identity || identity.nonce !== pending.nonce) return refuse("token");
  return {
    signedIn: true,
    returnPath: pending.returnPath,
    session: {
      accountId: identity.sub,
      sessionId: identity.sid ?? null,
      name: identity.name ?? null,
      identifier: identity.preferred_username ?? null,
      accessToken: tokens.data.access_token,
      refreshToken: tokens.data.refresh_token,
      expiresAt: Date.now() + tokens.data.expires_in * 1000,
    },
  };
}

/**
 * New tokens for a session, before its access token runs out. Save the new session before using it, and never
 * refresh the same one twice at once: a refresh token used again ends the whole sign-in.
 *
 * @example
 * const result = await refreshApplication(configuration, session);
 */
export async function refreshApplication(
  configuration: ApplicationConfiguration,
  session: ApplicationSession,
): Promise<ApplicationRefresh> {
  const answer = await ask(configuration, "/api/oauth/token", {
    grant_type: "refresh_token",
    refresh_token: session.refreshToken,
  });
  if (answer && !answer.ok && ERROR.safeParse(answer.body).data?.error === "invalid_grant")
    return { refreshed: false, reason: "ended" };
  const tokens = TOKENS.safeParse(answer?.ok ? answer.body : undefined);
  if (!tokens.success) return { refreshed: false, reason: "unavailable" };
  return {
    refreshed: true,
    session: {
      ...session,
      accessToken: tokens.data.access_token,
      refreshToken: tokens.data.refresh_token,
      expiresAt: Date.now() + tokens.data.expires_in * 1000,
    },
  };
}

/**
 * What an access token (a person's, or an agent's) allows in this application, now. Ask at every request, and never
 * keep the answer. Throws when the account site gives no clear answer, so nobody gets in by accident.
 *
 * @example
 * const access = await applicationAccess(configuration, { token });
 * if (!access.active || !access.permissions.has("platform.job.read")) return forbidden();
 */
export async function applicationAccess(
  configuration: ApplicationConfiguration,
  { token, resource }: { token: string; resource?: string },
): Promise<ApplicationAccess> {
  const answer = await ask(configuration, "/api/oauth/introspection", { token, ...(resource ? { resource } : {}) });
  const access = ACCESS.safeParse(answer?.ok ? answer.body : undefined);
  if (!access.success) throw new Error("the account site gave no clear answer about a token");
  if (!access.data.active) return { active: false };
  const { sub, owner, client_id: clientKey, permissions } = access.data;
  return {
    active: true,
    accountId: sub,
    ownerId: owner ?? null,
    clientKey: clientKey ?? null,
    permissions: new Set(permissions),
  };
}

/**
 * The session the account site says has ended, from the `logout_token` it posts; undefined when it isn't its word.
 * End every session of the application with this `sessionId`.
 *
 * @example
 * const ended = await readLogoutToken(configuration, (await request.formData()).get("logout_token"));
 */
export async function readLogoutToken(
  configuration: ApplicationConfiguration,
  token: string,
): Promise<{ accountId: string; sessionId: string } | undefined> {
  const claims = await readToken(configuration, token, "logout+jwt", LOGOUT);
  return claims && { accountId: claims.sub, sessionId: claims.sid };
}
