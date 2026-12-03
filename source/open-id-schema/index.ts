import { z } from "zod";

/** Every answer and request of the sign-in addresses, as the API document describes them (OAuth's own names). */

/** What proves a client or an agent: a token it signed itself, or only its name when it has no key. */
const PROOF = {
  client_id: z.string().optional().describe("The client's name. Enough for a client without a key."),
  client_assertion_type: z.literal("urn:ietf:params:oauth:client-assertion-type:jwt-bearer").optional(),
  client_assertion: z
    .string()
    .optional()
    .describe(
      "An ES256 JWT signed with the client's or agent's own key: iss and sub are its id, aud is the issuer, a new jti each time, at most 5 minutes long; an agent's kid is its key's id.",
    ),
};
const SCOPE = z.string().describe("What is asked for, separated by spaces.");

export const AUTHORIZATION_FIELDS = z.object({
  client_id: z.string(),
  redirect_uri: z.url(),
  response_type: z.literal("code"),
  scope: SCOPE,
  code_challenge: z.string().describe("The verifier's SHA-256, in base64url."),
  code_challenge_method: z.literal("S256"),
  state: z.string().optional(),
  nonce: z.string().optional(),
  prompt: z.string().optional().describe("none, login, consent or select_account."),
  max_age: z.string().optional().describe("Seconds since the person last signed in, at most."),
});

export const TOKEN_FIELDS = z.object({
  grant_type: z.enum([
    "authorization_code",
    "refresh_token",
    "client_credentials",
    "urn:ietf:params:oauth:grant-type:device_code",
  ]),
  ...PROOF,
  code: z.string().optional().describe("With authorization_code."),
  redirect_uri: z.string().optional().describe("With authorization_code: the same as when asking."),
  code_verifier: z.string().optional().describe("With authorization_code."),
  refresh_token: z.string().optional().describe("With refresh_token. Works once: keep the new one."),
  device_code: z.string().optional().describe("With the device code grant."),
  scope: SCOPE.optional(),
});

export const DEVICE_FIELDS = z.object({ client_id: z.string(), scope: SCOPE });
export const REVOCATION_FIELDS = z.object({ token: z.string(), ...PROOF });
export const INTROSPECTION_FIELDS = z.object({
  token: z.string().describe("An access token or an API key."),
  resource: z.string().optional().describe("The resource the action is on."),
  ...PROOF,
});
export const SIGN_OUT_FIELDS = z.object({
  client_id: z.string().optional(),
  post_logout_redirect_uri: z.string().optional(),
  state: z.string().optional(),
});

export const TOKEN_ANSWER = z.strictObject({
  token_type: z.literal("Bearer"),
  access_token: z.string(),
  expires_in: z.number().int().describe("Seconds."),
  scope: z.string(),
  refresh_token: z.string().optional(),
  id_token: z.string().optional().describe("With openid."),
});

export const DEVICE_ANSWER = z.strictObject({
  device_code: z.string().describe("The program's own: keep it secret."),
  user_code: z.string().describe("Show it to the person."),
  verification_uri: z.url().describe("Where the person types it."),
  verification_uri_complete: z.url(),
  expires_in: z.number().int().describe("Seconds."),
  interval: z.number().int().describe("Seconds to wait between asking."),
});

export const CLAIMS_ANSWER = z.strictObject({
  sub: z.string().describe("The account's id."),
  name: z.string().optional(),
  preferred_username: z.string().optional(),
  email: z.string().optional(),
  email_verified: z.boolean().optional(),
});

export const KEYS_ANSWER = z.strictObject({ keys: z.array(z.record(z.string(), z.unknown())) });

export const INTROSPECTION_ANSWER = z.union([
  z.strictObject({ active: z.literal(false) }),
  z.strictObject({
    active: z.literal(true),
    token_type: z.literal("Bearer"),
    iss: z.string(),
    sub: z.string().describe("The account's id."),
    owner: z.string().optional().describe("An agent's owner."),
    client_id: z.string().optional(),
    act: z.strictObject({ sub: z.string() }).optional().describe("The program acting for the person."),
    scope: z.string(),
    exp: z.number().int(),
    permissions: z.array(z.string()).describe("What is allowed now."),
  }),
]);

export const REFUSAL_ANSWER = z.strictObject({ error: z.string() });
