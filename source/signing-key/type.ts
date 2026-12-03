import type { KeyObject } from "node:crypto";

/** The key tokens are signed with now. */
export interface SigningKey {
  keyId: string;
  privateKey: KeyObject;
}

/** The published keys (a JSON Web Key Set), for whoever checks our tokens. */
export interface PublicSigningKeys {
  keys: (JsonWebKey & { kid: string; use: "sig"; alg: "ES256" })[];
}
