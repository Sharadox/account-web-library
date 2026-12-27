import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { identifierKey } from "@sharadox/account-web-library/identifier";
import type { TestApplicationSecret } from "@sharadox/account-web-library/test-application-secret/type";

/** The shortest secret taken, in characters (createApplicationSecret's are 43). */
const MINIMUM_SECRET_LENGTH = 32;

/** Refuses with a message that names only the entry's place, never a secret or anything else of the value. */
const refuse = (reason: string): never => {
  throw new Error(`TEST_APPLICATION_SECRETS: ${reason}`);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Reads development Applications' known `client_credentials` secrets from one value (the form the variable
 * `TEST_APPLICATION_SECRETS` holds them in): a JSON list of `{ "identifier": "<Application identifier>", "secret":
 * "<32 characters or more>" }`, each Application once (without regard to case), no other field. Nothing set is no
 * secret; anything malformed throws, with a message that names only the entry's place, never the value.
 *
 * @example
 * const secrets = readTestApplicationSecrets(process.env.TEST_APPLICATION_SECRETS);
 * // '[{"identifier":"sharadox-calendar-web-application","secret":"…"}]' → [{ identifier, secret }]
 */
export function readTestApplicationSecrets(text: string | undefined): TestApplicationSecret[] {
  if ((text ?? "").trim() === "") return [];
  let list: unknown;
  try {
    list = JSON.parse(text!);
  } catch {
    // JSON.parse's message quotes the text: never pass it on.
    return refuse("is not JSON");
  }
  if (!Array.isArray(list)) return refuse("is not a JSON list");
  const seen = new Set<string>();
  return list.map((entry: unknown, index) => {
    const place = `entry ${index + 1}`;
    if (!isRecord(entry)) return refuse(`${place} is not an object`);
    const { identifier, secret, ...rest } = entry;
    if (Object.keys(rest).length > 0) refuse(`${place} has a field other than identifier and secret`);
    if (typeof identifier !== "string" || !isDefinedIdentifier(identifier))
      refuse(`${place} has no valid Application identifier`);
    if (typeof secret !== "string" || secret.length < MINIMUM_SECRET_LENGTH)
      refuse(`${place} has no secret of ${MINIMUM_SECRET_LENGTH} characters or more`);
    const key = identifierKey(identifier as string);
    if (seen.has(key)) refuse(`${place} gives an Application given before`);
    seen.add(key);
    return { identifier: identifier as string, secret: secret as string };
  });
}
