/** One of the account system's own Actions. */
export interface AccountAction {
  key: string;
  /** Whether it needs a completed Authentication in the last 10 minutes. */
  requiresAuthentication: boolean;
}
