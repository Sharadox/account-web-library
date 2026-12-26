import type { ApplicationCredential } from "@sharadox/account-web-library/application-credential/type";

/** A form-encoded part of HTTP Basic (RFC 6749, 2.3.1): `+` is a space. */
const decode = (part: string) => decodeURIComponent(part.replace(/\+/g, " "));

/**
 * Who an OAuth request comes from: HTTP Basic (`Authorization: Basic base64(key:secret)`, each part form-encoded) or
 * the form's `client_id` and `client_secret`; undefined without an identifier or with a malformed header.
 *
 * @example
 * const credential = readApplicationCredential(request.headers, form);
 */
export function readApplicationCredential(headers: Headers, form: URLSearchParams): ApplicationCredential | undefined {
  const authorization = headers.get("authorization") ?? "";
  if (authorization.startsWith("Basic ")) {
    const text = Buffer.from(authorization.slice(6), "base64").toString();
    const colon = text.indexOf(":");
    if (colon < 0) return undefined;
    try {
      return { applicationIdentifier: decode(text.slice(0, colon)), applicationSecret: decode(text.slice(colon + 1)) };
    } catch {
      return undefined;
    }
  }
  const applicationIdentifier = form.get("client_id");
  if (!applicationIdentifier) return undefined;
  const applicationSecret = form.get("client_secret");
  return applicationSecret === null ? { applicationIdentifier } : { applicationIdentifier, applicationSecret };
}
