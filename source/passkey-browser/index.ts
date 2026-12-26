"use client";
import {
  startAuthentication,
  startRegistration,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import type { PasskeyBrowserResult } from "@sharadox/account-web-library/passkey-browser/type";

/**
 * The one input given to every passkey's PRF extension: SHA-256 of `sharadox-account-key-v1`, so a discoverable
 * sign-in can ask for it before anyone knows the account. It equals end-to-end-encryption-web-library's
 * `PASSKEY_PRF_INPUT` (defined here too until that package is on npm; a test checks the digest).
 *
 * @example
 * navigator.credentials.get({ publicKey: { ...options, extensions: { prf: { eval: { first: PASSKEY_PRF_INPUT } } } } });
 */
export const PASSKEY_PRF_INPUT: Uint8Array = new Uint8Array([
  239, 152, 153, 184, 183, 22, 101, 144, 239, 31, 191, 147, 118, 40, 31, 109, 246, 198, 73, 194, 51, 47, 66, 45, 253,
  103, 147, 176, 97, 121, 190, 54,
]);

type Results = { prf?: { enabled?: boolean; results?: { first?: BufferSource } } } & Record<string, unknown>;

/** The ceremony's options with the PRF extension evaluated on the fixed input. */
const withPrf = <Options extends { publicKey?: { extensions?: object } }>(options: Options): Options => ({
  ...options,
  publicKey: {
    ...options.publicKey,
    extensions: { ...options.publicKey?.extensions, prf: { eval: { first: PASSKEY_PRF_INPUT } } },
  },
});

/** Takes the PRF output out of an answer: the answer to send, and the output to keep. */
function separate<Response extends { clientExtensionResults: object }>(
  response: Response,
): PasskeyBrowserResult<Response> {
  const { prf, ...others } = response.clientExtensionResults as Results;
  const first = prf?.results?.first;
  const prfOutput = !first
    ? null
    : first instanceof ArrayBuffer
      ? new Uint8Array(first)
      : new Uint8Array(first.buffer, first.byteOffset, first.byteLength).slice();
  const kept = prf?.enabled === undefined ? others : { ...others, prf: { enabled: prf.enabled } };
  return { response: { ...response, clientExtensionResults: kept }, prfOutput };
}

/**
 * Registers a passkey in the browser with the options of `startPasskeyRegistration`, asking its authenticator for PRF
 * on the fixed input: gives the answer for `completePasskeyRegistration` (without the PRF output) and the output when
 * the authenticator gave one at once (some give it only at the first sign-in).
 *
 * @example
 * const { response, prfOutput } = await registerPasskey(options);
 * await fetch("/api/passkey/registration/complete", { method: "POST", body: JSON.stringify({ response }) });
 */
export async function registerPasskey(
  optionsJSON: PublicKeyCredentialCreationOptionsJSON,
): Promise<PasskeyBrowserResult<RegistrationResponseJSON>> {
  return separate(await startRegistration({ optionsJSON, overrideCreateOptions: withPrf }));
}

/**
 * Signs in with a passkey in the browser with the options of `startPasskeyAuthentication` (any passkey of the relying
 * party; `browserAutofill` for the conditional, autofill one), evaluating PRF on the fixed input: gives the answer for
 * `verifyPasskeyAuthentication` (without the PRF output) and the output that opens the account key, when given.
 *
 * @example
 * const { response, prfOutput } = await authenticateWithPasskey(options);
 */
export async function authenticateWithPasskey(
  optionsJSON: PublicKeyCredentialRequestOptionsJSON,
  { browserAutofill = false }: { browserAutofill?: boolean } = {},
): Promise<PasskeyBrowserResult<AuthenticationResponseJSON>> {
  return separate(
    await startAuthentication({ optionsJSON, useBrowserAutofill: browserAutofill, overrideGetOptions: withPrf }),
  );
}
