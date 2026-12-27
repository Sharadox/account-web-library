import { z } from "zod";

/** Base64url without padding of at most `bytes` bytes (4 characters for every 3 bytes). */
const base64Url = (bytes: number) =>
  z
    .string()
    .min(1)
    .max(Math.ceil((bytes * 4) / 3))
    .regex(/^[A-Za-z0-9_-]+$/);

/** A credential id: at most 1 023 bytes (WebAuthn). */
const CREDENTIAL_IDENTIFIER = base64Url(1_023);

/**
 * The largest parts of an answer, in bytes, with room for every algorithm offered (`passkeyAlgorithms`): the largest,
 * post-quantum ML-DSA-87, has 4 627-byte signatures and 2 592-byte public keys, and its attestations may carry
 * certificates of the same sizes.
 *
 * @example
 * PASSKEY_RESPONSE_MAXIMUM_BYTES.signature; // 8192
 */
export const PASSKEY_RESPONSE_MAXIMUM_BYTES = {
  /** The client data (JSON): its challenge, origin and type. */
  clientDataJSON: 8 * 1_024,
  /** A registration's attestation (the authenticator data with the public key, and any signature and certificates). */
  attestationObject: 64 * 1_024,
  /** A registration's authenticator data, holding the public key. */
  registrationAuthenticatorData: 64 * 1_024,
  /** A registration's public key (SubjectPublicKeyInfo). */
  publicKey: 8 * 1_024,
  /** An assertion's authenticator data (no public key: the relying party's hash, flags, counter and extensions). */
  authenticationAuthenticatorData: 8 * 1_024,
  /** An assertion's signature. */
  signature: 8 * 1_024,
  /** The user handle: at most 64 bytes (WebAuthn). */
  userHandle: 64,
} as const;
const MAXIMUM = PASSKEY_RESPONSE_MAXIMUM_BYTES;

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
    clientDataJSON: base64Url(MAXIMUM.clientDataJSON),
    attestationObject: base64Url(MAXIMUM.attestationObject),
    authenticatorData: base64Url(MAXIMUM.registrationAuthenticatorData).optional(),
    publicKey: base64Url(MAXIMUM.publicKey).optional(),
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
    clientDataJSON: base64Url(MAXIMUM.clientDataJSON),
    authenticatorData: base64Url(MAXIMUM.authenticationAuthenticatorData),
    signature: base64Url(MAXIMUM.signature),
    userHandle: base64Url(MAXIMUM.userHandle).optional(),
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
