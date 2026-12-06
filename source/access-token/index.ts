import { createHash, randomBytes } from "node:crypto";

/**
 * A new Access token (256 random bits, base64url) for a cookie or an `Authorization: Bearer` header, and the hash to
 * store instead: a leaked table gives no Access. A plain SHA-256 is enough for tokens this random.
 *
 * @example
 * const { token, hash } = createAccessToken();
 */
export function createAccessToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashAccessToken(token) };
}

/**
 * The stored form of an Access token.
 *
 * @example
 * hashAccessToken(token); // compare with access.token_hash
 */
export function hashAccessToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}
