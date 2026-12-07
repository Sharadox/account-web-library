import { pruneRateLimits } from "@sharadox/protection-web-library/rate-limit-prune";
import { pruneUsedChallenges } from "@sharadox/protection-web-library/used-challenge-prune";
import { handleInactiveAccounts } from "@sharadox/account-web-library/account-inactivity";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AccountMaintenanceReport } from "@sharadox/account-web-library/account-maintenance/type";
import { sweepOrphanFiles } from "@sharadox/account-web-library/file-sweep";

/** Rate-limit buckets untouched for a day are full again: deleting them changes nothing. */
const BUCKET_IDLE_MILLISECONDS = 86_400_000;

const count = (result: { numDeletedRows: bigint }) => Number(result.numDeletedRows);

/**
 * The daily cleanup: deletes what has no use anymore. First the accounts idle for two years, after warning them 6, 3
 * and 1 months before, each in its language (`handleInactiveAccounts`); then expired Authentication Codes, Accesses and authorization
 * codes; ended issued Punishments; then Contacts and Identifiers with no account and no issued Punishment (a new account could have
 * taken them until now); then the protection tables' idle rate-limit buckets and expired used challenges; then the
 * objects under the server's branch that no file row has, older than a day (`sweepOrphanFiles`). Run it
 * from a daily scheduled job.
 *
 * @example
 * const report = await runAccountMaintenance(server);
 */
export async function runAccountMaintenance(
  server: AccountServer,
  { now = Date.now() }: { now?: number } = {},
): Promise<AccountMaintenanceReport> {
  const { database } = server;
  const at = new Date(now);
  const inactivity = await handleInactiveAccounts(server, { now });
  const authenticationCodes = count(
    await database.deleteFrom("authentication_code").where("expires_at", "<=", at).executeTakeFirst(),
  );
  const accesses = count(
    await database
      .deleteFrom("access")
      .where("id", "in", database.selectFrom("access_expiry").select("access_id").where("expires_at", "<=", at))
      .executeTakeFirst(),
  );
  const authorizationCodes = count(
    await database.deleteFrom("authorization_code").where("expires_at", "<=", at).executeTakeFirst(),
  );
  const issuedPunishments = count(
    await database
      .deleteFrom("issued_punishment")
      .where(
        "id",
        "in",
        database.selectFrom("issued_punishment_end").select("issued_punishment_id").where("ends_at", "<=", at),
      )
      .executeTakeFirst(),
  );
  const contacts = count(
    await database
      .deleteFrom("contact")
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(selectFrom("account_contact").select("id").whereRef("account_contact.contact_id", "=", "contact.id")),
        ),
      )
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom("issued_punishment_contact")
              .select("id")
              .whereRef("issued_punishment_contact.contact_id", "=", "contact.id"),
          ),
        ),
      )
      .executeTakeFirst(),
  );
  const identifiers = count(
    await database
      .deleteFrom("identifier")
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom("account_identifier")
              .select("id")
              .whereRef("account_identifier.identifier_id", "=", "identifier.id"),
          ),
        ),
      )
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom("issued_punishment_identifier")
              .select("id")
              .whereRef("issued_punishment_identifier.identifier_id", "=", "identifier.id"),
          ),
        ),
      )
      .executeTakeFirst(),
  );
  const rateLimitBuckets = await pruneRateLimits(database, { before: new Date(now - BUCKET_IDLE_MILLISECONDS) });
  const usedChallenges = await pruneUsedChallenges(database, { now });
  const orphanObjects = await sweepOrphanFiles(server, { now });
  return {
    authenticationCodes,
    accesses,
    authorizationCodes,
    issuedPunishments,
    contacts,
    identifiers,
    rateLimitBuckets,
    usedChallenges,
    ...inactivity,
    orphanObjects,
  };
}
