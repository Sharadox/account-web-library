import type { AccountPublicKey } from "@sharadox/account-web-library/account-public-key-read/type";

/**
 * An account's current public keys with its id: no Identifier (encrypted, and a folder needs only the id) and no
 * fingerprint (the folder client computes it from the keys).
 */
export type AccountPublicKeyById = Pick<
  AccountPublicKey,
  "accountId" | "generation" | "encryptionPublicKey" | "signingPublicKey"
>;
