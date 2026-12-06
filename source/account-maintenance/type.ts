/** How many of each thing the daily cleanup deleted. */
export interface AccountMaintenanceReport {
  authenticationCodes: number;
  accesses: number;
  authorizationCodes: number;
  penalties: number;
  contacts: number;
  identifiers: number;
  rateLimitBuckets: number;
  usedChallenges: number;
}
