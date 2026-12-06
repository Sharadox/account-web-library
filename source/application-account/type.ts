/** One of an account's Application Accounts: an Application it uses. */
export interface ApplicationAccountView {
  applicationId: string;
  identifier: string;
  createdAt: Date;
  /** The Application hosting the account system: its Application Account goes only with the whole account. */
  hosting: boolean;
  /** Whether the account owns the Application (leaving it keeps the ownership). */
  owned: boolean;
}

/**
 * What deleting an Application Account came to (`application-account`: the account has none in that Application;
 * `hosting-application`: the hosting Application's goes only with Delete Account; `file-storage`: one of its objects
 * couldn't be deleted, so everything stays, to try again).
 */
export type ApplicationAccountDeletion =
  { deleted: true } | { deleted: false; reason: "application-account" | "hosting-application" | "file-storage" };
