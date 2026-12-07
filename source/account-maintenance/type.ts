import type { InactiveAccountHandling } from "@sharadox/account-web-library/account-inactivity/type";

/** How many of each thing the daily cleanup deleted, and the inactive accounts it deleted or warned. */
export interface AccountMaintenanceReport extends InactiveAccountHandling {
  authenticationCodes: number;
  accesses: number;
  authorizationCodes: number;
  issuedPunishments: number;
  contacts: number;
  identifiers: number;
  rateLimitBuckets: number;
  usedChallenges: number;
  /** Objects under the server's branch without a file row, older than a day (`sweepOrphanFiles`). */
  orphanObjects: number;
}
