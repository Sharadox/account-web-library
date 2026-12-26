/** What `prepareTestAuthenticators` did, by Identifier, or why it did nothing. */
export type TestAuthenticatorPrepare =
  | {
      status: "prepared";
      /** Accounts given an Authenticator Application with their secret. */
      added: string[];
      /** Accounts that had one with that secret already. */
      kept: string[];
      /** Identifiers no account has: skipped. */
      missing: string[];
    }
  | { status: "refused"; reason: "branch-protected" };
