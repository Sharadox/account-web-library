import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountLimits, AccountServer } from "@sharadox/account-web-library/account-server/type";

/**
 * The limits used when a server doesn't set them: 3 codes per Contact then one per 5 minutes; 10 per address group
 * then one a minute; 200 for everyone then one a second; 20 typed codes per address group then one per 30 seconds;
 * 600 Application requests per address group then ten a second; 30 passkey sign-ins per address group then one every
 * 6 seconds; 60 public-key reads per account then one a second; 1,000 Communications per sending Application then ten
 * a second, and 20 per account then one every 3 minutes; 2,000 Emails per UTC day; proof of work of 14 bits.
 */
export const DEFAULT_ACCOUNT_LIMITS: AccountLimits = {
  perContact: { capacity: 3, refillPerSecond: 1 / 300 },
  perAddress: { capacity: 10, refillPerSecond: 1 / 60 },
  global: { capacity: 200, refillPerSecond: 1 },
  verificationsPerAddress: { capacity: 20, refillPerSecond: 1 / 30 },
  applicationRequestsPerAddress: { capacity: 600, refillPerSecond: 10 },
  passkeyAuthenticationsPerAddress: { capacity: 30, refillPerSecond: 1 / 6 },
  publicKeyReadsPerAccount: { capacity: 60, refillPerSecond: 1 },
  communicationsPerApplication: { capacity: 1000, refillPerSecond: 10 },
  communicationsPerAccount: { capacity: 20, refillPerSecond: 1 / 180 },
  dailyEmails: 2_000,
  difficulty: 14,
};

/**
 * A server's limits: its own where set, the defaults elsewhere.
 *
 * @example
 * const { perContact } = accountLimits(server);
 */
export function accountLimits(server: Pick<AccountServer, "limits">): AccountLimits {
  return { ...DEFAULT_ACCOUNT_LIMITS, ...server.limits };
}

/**
 * The server's database seen through the account tables alone, for helpers that take `Kysely<AccountDatabase>`
 * (its transactions then have that type too).
 *
 * @example
 * await accountTables(server).transaction().execute((transaction) => changeName(transaction, { accountId, name }));
 */
export function accountTables(server: Pick<AccountServer, "database">): Kysely<AccountDatabase> {
  return server.database;
}
