import { createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import type { SignedToken, TokenSigning } from "@sharadox/account-web-library/signed-token/type";

const PART = /^[A-Za-z0-9_-]+$/;
const SIGNATURE_BYTES = 64;

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (part: string): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    return value as Record<string, unknown>;
  } catch {
    return undefined;
  }
};
const publicKeyOf = (key: JsonWebKey): KeyObject | undefined => {
  if (key.kty !== "EC" || key.crv !== "P-256") return undefined;
  try {
    return createPublicKey({ key, format: "jwk" });
  } catch {
    return undefined;
  }
};

/**
 * Signs claims as a JSON Web Token with ES256, the only algorithm used here (ID and logout tokens).
 *
 * @example
 * createSignedToken({ iss, sub, aud, exp, iat }, { privateKey, keyId, type: "JWT" });
 */
export function createSignedToken(
  claims: Record<string, unknown>,
  { privateKey, keyId, type, header = {} }: TokenSigning,
): string {
  const content = `${encode({ alg: "ES256", typ: type, kid: keyId, ...header })}.${encode(claims)}`;
  const signature = sign("sha256", Buffer.from(content), { key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${content}.${signature.toString("base64url")}`;
}

/**
 * Reads a JSON Web Token signed with ES256 by the key `findKey` returns for its `kid`; undefined for any other
 * algorithm or key, a wrong signature, or anything malformed. Only the signature is checked: the claims are the
 * caller's to check.
 *
 * @example
 * const token = readSignedToken(assertion, (keyId) => keys.get(keyId));
 * if (token?.claims.aud !== issuer) return refused();
 */
export function readSignedToken(
  token: string,
  findKey: (keyId: string | undefined) => JsonWebKey | undefined,
): SignedToken | undefined {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts.every((part) => PART.test(part))) return undefined;
  const [head, body, signature] = parts as [string, string, string];
  const header = decode(head);
  if (header?.alg !== "ES256" || "crit" in header) return undefined;
  const key = findKey(typeof header.kid === "string" ? header.kid : undefined);
  const publicKey = key && publicKeyOf(key);
  const bytes = Buffer.from(signature, "base64url");
  if (!publicKey || bytes.length !== SIGNATURE_BYTES) return undefined;
  const valid = verify("sha256", Buffer.from(`${head}.${body}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, bytes);
  const claims = valid ? decode(body) : undefined;
  return claims && { header, claims };
}
