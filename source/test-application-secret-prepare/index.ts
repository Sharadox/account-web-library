import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { hashApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { TestApplicationSecret } from "@sharadox/account-web-library/test-application-secret/type";
import type { TestApplicationSecretPrepare } from "@sharadox/account-web-library/test-application-secret-prepare/type";

/**
 * Gives development Applications a known `client_credentials` secret (`readTestApplicationSecrets`), so a product's
 * preview (Sharadox Calendar's) keeps signing in as itself after every test data reset, which empties
 * `application_secret` with everything else. Stored only as its SHA-256 (`hashApplicationSecret`), exactly as the
 * owner's Application Secret card stores one, so `verifyApplicationSecret` and the token endpoint take it.
 * Run in the seed after the Applications exist: after `prepareAccountSystem`, whose `subApplications` sets up the
 * products' sub-Applications (a product's own deploy step, `setUpSubApplication`, never touches the secret, so it
 * may run before or after). An Application that has that secret keeps it, one with another gets this one, an
 * identifier no Application has is skipped, and running it again changes nothing. Never on `index` (production);
 * the site checks too that its database is the development one.
 *
 * @example
 * await prepareAccountSystem(server, { owner, rules, previewAccounts, subApplications });
 * await prepareTestApplicationSecrets(server, readTestApplicationSecrets(process.env.TEST_APPLICATION_SECRETS));
 */
export async function prepareTestApplicationSecrets(
  server: AccountServer,
  secrets: readonly TestApplicationSecret[],
): Promise<TestApplicationSecretPrepare> {
  if (server.application.branch === "index") return { status: "refused", reason: "branch-protected" };
  const result = { status: "prepared" as const, set: [] as string[], kept: [] as string[], missing: [] as string[] };
  for (const { identifier, secret } of secrets) {
    const application = await server.database
      .selectFrom("application")
      .leftJoin("application_secret", "application_secret.application_id", "application.id")
      .select(["application.id", "application_secret.secret_hash"])
      .where(identifierIs("application.identifier", identifier))
      .executeTakeFirst();
    if (!application) {
      result.missing.push(identifier);
      continue;
    }
    const secretHash = hashApplicationSecret(secret);
    if (application.secret_hash === secretHash) {
      result.kept.push(identifier);
      continue;
    }
    await server.database
      .insertInto("application_secret")
      .values({ application_id: application.id, secret_hash: secretHash })
      .onConflict((conflict) => conflict.column("application_id").doUpdateSet({ secret_hash: secretHash }))
      .execute();
    result.set.push(identifier);
  }
  return result;
}
