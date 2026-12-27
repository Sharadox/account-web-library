import { SettingsService } from "@simplewebauthn/server";

/**
 * The signature algorithms a passkey may use, by their COSE identifiers: post-quantum ML-DSA at its three levels
 * (FIPS 204; RFC 9881's COSE AKP keys), then EdDSA, ES256, ES384 and RS256. The list is the library's own, so a
 * dependency's update can't change what is offered.
 *
 * @example
 * PASSKEY_ALGORITHM.mlDsa44; // -48
 */
export const PASSKEY_ALGORITHM = {
  mlDsa44: -48,
  mlDsa65: -49,
  mlDsa87: -50,
  edDsa: -8,
  es256: -7,
  es384: -35,
  rs256: -257,
} as const;

const POST_QUANTUM = [PASSKEY_ALGORITHM.mlDsa44, PASSKEY_ALGORITHM.mlDsa65, PASSKEY_ALGORITHM.mlDsa87];
const CLASSICAL = [PASSKEY_ALGORITHM.edDsa, PASSKEY_ALGORITHM.es256, PASSKEY_ALGORITHM.es384, PASSKEY_ALGORITHM.rs256];

/**
 * The algorithms passkey registrations offer and accept, most preferred first: ML-DSA-44, ML-DSA-65 and ML-DSA-87
 * (post-quantum) when the runtime can verify them (WebCrypto's ML-DSA: Node 24.7 and later), then EdDSA, ES256,
 * ES384 and RS256. An authenticator takes the first it supports.
 *
 * @example
 * generateRegistrationOptions({ …, supportedAlgorithmIDs: passkeyAlgorithms() });
 */
export function passkeyAlgorithms(postQuantum: boolean = SettingsService.runtimeSupportsPQC()): number[] {
  return postQuantum ? [...POST_QUANTUM, ...CLASSICAL] : [...CLASSICAL];
}
