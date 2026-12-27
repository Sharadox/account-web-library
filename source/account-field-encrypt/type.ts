import type { ColumnEncryptReport } from "@sharadox/field-encryption-web-library/column-encrypt/type";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/** The four personal columns of the account system, encrypted on our servers. */
export type AccountFieldColumn =
  "account.account.name" | "account.identifier.value" | "account.email.address" | "account.punishment_review.statement";

/** What `encryptAccountFields` takes. */
export interface AccountFieldEncryptOptions {
  /** The keys: every value is encrypted under the current one. */
  keyring: FieldKeyring;
  /** Run everything, then roll it all back, and report; false by default. */
  dryRun?: boolean;
}

/** What `encryptAccountFields` did, column by column: counts only, never a value. */
export type AccountFieldEncryptReport = Record<AccountFieldColumn, ColumnEncryptReport>;
