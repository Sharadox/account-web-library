/** What the daily run did about inactive accounts. */
export interface InactiveAccountHandling {
  /** Accounts deleted after two years without activity. */
  inactiveAccountsDeleted: number;
  /** Accounts sent an inactivity warning (in their bell, and to each of their Emails that has it on). */
  inactivityWarnings: number;
  /** Accounts whose warning couldn't be sent: the next run tries again. */
  inactivityWarningsFailed: number;
}
