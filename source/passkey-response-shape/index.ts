import { z } from "zod";

/** Base64url without padding, at most `maximum` characters. */
const base64Url = (maximum: number) =>
  z
    .string()
    .min(1)
    .max(maximum)
    .regex(/^[A-Za-z0-9_-]+$/);

/** A credential id: at most 1 023 bytes (WebAuthn), so 1 364 characters. */
const CREDENTIAL_IDENTIFIER = base64Url(1_364);

/**
 * What the client may say of PRF: whether the authenticator has it, never its output. The output opens the account
 * key, so the server refuses any answer carrying `results`: a client sending it has a bug to fix.
 */
const EXTENSION_RESULTS = z.object({
  prf: z.strictObject({ enabled: z.boolean().optional() }).optional(),
});

const common = {
  id: CREDENTIAL_IDENTIFIER,
  rawId: CREDENTIAL_IDENTIFIER,
  type: z.literal("public-key"),
  clientExtensionResults: EXTENSION_RESULTS,
  authenticatorAttachment: z.enum(["platform", "cross-platform"]).optional(),
};

/**
 * A WebAuthn registration answer as `@simplewebauthn/browser` sends it (`RegistrationResponseJSON`), its sizes
 * bounded; parts it doesn't know are dropped.
 *
 * @example
 * const parsed = REGISTRATION_RESPONSE_SHAPE.safeParse(body.response);
 */
export const REGISTRATION_RESPONSE_SHAPE = z.object({
  ...common,
  response: z.object({
    clientDataJSON: base64Url(8_192),
    attestationObject: base64Url(65_536),
    authenticatorData: base64Url(65_536).optional(),
    publicKey: base64Url(8_192).optional(),
    publicKeyAlgorithm: z.number().int().optional(),
    transports: z.array(z.string().max(32)).max(16).optional(),
  }),
});

/**
 * A WebAuthn assertion as `@simplewebauthn/browser` sends it (`AuthenticationResponseJSON`), its sizes bounded.
 *
 * @example
 * const parsed = AUTHENTICATION_RESPONSE_SHAPE.safeParse(body.response);
 */
export const AUTHENTICATION_RESPONSE_SHAPE = z.object({
  ...common,
  response: z.object({
    clientDataJSON: base64Url(8_192),
    authenticatorData: base64Url(8_192),
    signature: base64Url(1_024),
    userHandle: base64Url(128).optional(),
  }),
});

/**
 * The challenge a client signed, read from its client data (base64url JSON), or undefined when there is none.
 *
 * @example
 * const challenge = readClientChallenge(response.response.clientDataJSON);
 */
export function readClientChallenge(clientDataJSON: string): string | undefined {
  try {
    const data: unknown = JSON.parse(Buffer.from(clientDataJSON, "base64url").toString("utf8"));
    const challenge = (data as { challenge?: unknown } | null)?.challenge;
    return typeof challenge === "string" ? challenge : undefined;
  } catch {
    return undefined;
  }
}
