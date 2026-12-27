/** What `prepareTestApplicationSecrets` did, by Application identifier, or why it did nothing. */
export type TestApplicationSecretPrepare =
  | {
      status: "prepared";
      /** Applications given their known secret (none before, or another one). */
      set: string[];
      /** Applications that had that secret already. */
      kept: string[];
      /** Identifiers no Application has: skipped. */
      missing: string[];
    }
  | { status: "refused"; reason: "branch-protected" };
