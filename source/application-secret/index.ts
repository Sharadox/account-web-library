import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import type {
  ApplicationSecretCheck,
  ApplicationSecretCreate,
  ApplicationSecretDelete,
} from "@sharadox/account-web-library/application-secret/type";

/**
 * How an Application's secret is stored: its SHA-256, base64url. The one hash every writer of `application_secret`
 * uses (`createApplicationSecret`, `prepareTestApplicationSecrets`) and `verifyApplicationSecret` compares.
 *
 * @example
 * await database.insertInto("application_secret").values({ application_id, secret_hash: hashApplicationSecret(secret) });
 */
export const hashApplicationSecret = (secret: string): string =>
  createHash("sha256").update(secret).digest("base64url");

/**
 * Makes a new secret for an Application that runs on a server (only the owner), replacing any previous one: 256
 * random bits, returned this once, stored only as its SHA-256. With a secret, exchanging an authorization code needs
 * it; without one, the Application is public and PKCE alone protects it.
 *
 * @example
 * const result = await createApplicationSecret(database, { actorAccountId, applicationId });
 * if (result.created) show(result.secret);
 */
export async function createApplicationSecret(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId }: { actorAccountId: string; applicationId: string },
): Promise<ApplicationSecretCreate> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { created: false, reason: "owner" };
  const secret = randomBytes(32).toString("base64url");
  await database
    .insertInto("application_secret")
    .values({ application_id: applicationId, secret_hash: hashApplicationSecret(secret) })
    .onConflict((conflict) =>
      conflict.column("application_id").doUpdateSet({ secret_hash: hashApplicationSecret(secret) }),
    )
    .execute();
  return { created: true, secret };
}

/**
 * Removes an Application's secret (only the owner): it becomes public.
 *
 * @example
 * await removeApplicationSecret(database, { actorAccountId, applicationId });
 */
export async function removeApplicationSecret(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId }: { actorAccountId: string; applicationId: string },
): Promise<ApplicationSecretDelete> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { removed: false, reason: "owner" };
  await database.deleteFrom("application_secret").where("application_id", "=", applicationId).execute();
  return { removed: true };
}

/**
 * Whether an Application has a secret (`absent`: it is public) and whether `secret` is it, compared in constant time.
 *
 * @example
 * if ((await verifyApplicationSecret(database, { applicationId, secret })) === "invalid") return invalidClient();
 */
export async function verifyApplicationSecret(
  database: Kysely<AccountDatabase>,
  { applicationId, secret }: { applicationId: string; secret: string },
): Promise<ApplicationSecretCheck> {
  const stored = await database
    .selectFrom("application_secret")
    .select("secret_hash")
    .where("application_id", "=", applicationId)
    .executeTakeFirst();
  if (!stored) return "absent";
  const expected = Buffer.from(stored.secret_hash);
  const given = Buffer.from(hashApplicationSecret(secret));
  return expected.length === given.length && timingSafeEqual(expected, given) ? "valid" : "invalid";
}
