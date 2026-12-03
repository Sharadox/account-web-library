import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  AuthorizationPrompt,
  AuthorizationRequestReading,
} from "@sharadox/account-web-library/authorization-request/type";

/** The scopes that aren't an application's permissions. */
export const STANDARD_SCOPES = ["openid", "profile", "email", "offline_access"];

const PROMPTS: readonly string[] = ["none", "login", "consent", "select_account"] satisfies AuthorizationPrompt[];
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const AGE = /^\d{1,9}$/;
const SCOPE = /^[a-z0-9._-]+( [a-z0-9._-]+)*$/;
const SCOPE_LENGTH = 2_000;
const TEXT_LENGTH = 500;

/**
 * Reads and checks a client's request for a person to sign in (OAuth 2.1 authorization code with PKCE): the client
 * and its exact address first, and only then anything that may be answered to that address. Every field may be given
 * once; signed request objects are not supported.
 *
 * @example
 * const reading = await readAuthorizationRequest(database, new URL(request.url).searchParams);
 * if (!reading.valid && !reading.redirect) return new Response(null, { status: 400 });
 */
export async function readAuthorizationRequest(
  database: Kysely<AccountDatabase>,
  fields: URLSearchParams,
): Promise<AuthorizationRequestReading> {
  const field = (name: string): string | null => fields.get(name);
  const repeated = (name: string) => fields.getAll(name).length > 1;
  const key = field("client_id");
  const address = field("redirect_uri");
  if (!key || !address || repeated("client_id") || repeated("redirect_uri"))
    return { valid: false, error: "invalid_request" };
  const client = await database
    .selectFrom("client")
    .innerJoin("client_address", "client_address.client_id", "client.id")
    .select(["client.id", "client.key", "client.name", "client.trusted"])
    .where("client.key", "=", key)
    .where("client_address.kind", "=", "redirect")
    .where("client_address.value", "=", address)
    .executeTakeFirst();
  if (!client) return { valid: false, error: "invalid_request" };

  const givenState = field("state");
  const state = givenState !== null && givenState.length <= TEXT_LENGTH ? givenState : null;
  const refuse = (error: "invalid_request" | "unsupported_response_type" | "invalid_scope") =>
    ({ valid: false, error, redirect: { address, state } }) as const;
  if ([...new Set(fields.keys())].some(repeated)) return refuse("invalid_request");
  if (field("response_type") !== "code") return refuse("unsupported_response_type");
  const codeChallenge = field("code_challenge") ?? "";
  const nonce = field("nonce");
  const age = field("max_age");
  const prompt = (field("prompt") ?? "").split(" ").filter(Boolean);
  if (
    state !== givenState ||
    !CHALLENGE.test(codeChallenge) ||
    field("code_challenge_method") !== "S256" ||
    (nonce !== null && nonce.length > TEXT_LENGTH) ||
    (age !== null && !AGE.test(age)) ||
    !prompt.every((value) => PROMPTS.includes(value)) ||
    (prompt.includes("none") && prompt.length > 1) ||
    fields.has("request") ||
    fields.has("request_uri")
  )
    return refuse("invalid_request");
  const scope = await readScope(database, field("scope"));
  if (!scope) return refuse("invalid_scope");
  return {
    valid: true,
    request: {
      client,
      redirectAddress: address,
      scope,
      state,
      nonce,
      codeChallenge,
      prompt: prompt as AuthorizationPrompt[],
      maximumAgeSeconds: age === null ? null : Number(age),
    },
  };
}

/**
 * A scope as a list, each once; undefined when it is empty, too long, or names anything that doesn't exist (a
 * standard scope or an application's permission).
 *
 * @example
 * await readScope(database, "openid platform.job.read"); // ["openid", "platform.job.read"]
 */
export async function readScope(database: Kysely<AccountDatabase>, text: string | null): Promise<string[] | undefined> {
  if (!text || text.length > SCOPE_LENGTH || !SCOPE.test(text)) return undefined;
  const scope = [...new Set(text.split(" "))];
  const permissions = scope.filter((value) => !STANDARD_SCOPES.includes(value));
  if (permissions.length === 0) return scope;
  const known = await database.selectFrom("permission").select("key").where("key", "in", permissions).execute();
  return known.length === permissions.length ? scope : undefined;
}
