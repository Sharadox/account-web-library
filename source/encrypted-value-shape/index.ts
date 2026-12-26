import { z } from "zod";

/** Base64url without padding, of any length. */
const BASE_64_URL = "[A-Za-z0-9_-]";
/** 32 bytes in base64url without padding: 43 characters. */
const THIRTY_TWO_BYTES = `${BASE_64_URL}{43}`;
/** `e2e1.<key identifier>.<12-byte nonce>.<ciphertext and its 16-byte tag, at least>`. */
const SEALED = `e2e1\\.[A-Za-z0-9-]{1,64}\\.${BASE_64_URL}{16}\\.${BASE_64_URL}{22,}`;
/** The longest encrypted value the account system keeps (an account's private keys are a few hundred). */
const SEALED_MAXIMUM_LENGTH = 16_384;

/**
 * An X25519 or Ed25519 public key: 32 bytes in base64url without padding. Checked for its shape only: the server
 * stores what the client made.
 *
 * @example
 * PUBLIC_KEY_SHAPE.safeParse(encryptionPublicKey).success; // true
 */
export const PUBLIC_KEY_SHAPE = z.string().regex(new RegExp(`^${THIRTY_TWO_BYTES}$`));

/**
 * 32 random bytes in base64url without padding: a passkey wrap's salt, a device share.
 *
 * @example
 * RANDOM_KEY_SHAPE.safeParse(salt).success; // true
 */
export const RANDOM_KEY_SHAPE = z.string().regex(new RegExp(`^${THIRTY_TWO_BYTES}$`));

/**
 * A value encrypted end to end in someone's client (`e2e1.<key identifier>.<nonce>.<ciphertext and tag>`,
 * end-to-end-encryption-web-library's format): its shape only, as the server can't open it.
 *
 * @example
 * SEALED_SHAPE.safeParse(privateKeyCiphertext).success; // true
 */
export const SEALED_SHAPE = z
  .string()
  .max(SEALED_MAXIMUM_LENGTH)
  .regex(new RegExp(`^${SEALED}$`));

/**
 * A key wrapped to someone's X25519 public key (`p1.<ephemeral public key>.<sealed key>`,
 * end-to-end-encryption-web-library's `wrapToPublicKey`): its shape only.
 *
 * @example
 * PUBLIC_KEY_WRAP_SHAPE.safeParse(wrappedFolderKey).success; // true
 */
export const PUBLIC_KEY_WRAP_SHAPE = z
  .string()
  .max(SEALED_MAXIMUM_LENGTH)
  .regex(new RegExp(`^p1\\.${THIRTY_TWO_BYTES}\\.${SEALED}$`));
