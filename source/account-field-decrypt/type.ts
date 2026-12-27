import type { ColumnDecryptReport } from "@sharadox/field-encryption-web-library/column-decrypt/type";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import type { AccountFieldColumn } from "@sharadox/account-web-library/account-field-encrypt/type";

/** What `decryptAccountFields` takes. */
export interface AccountFieldDecryptOptions {
  /** The keys: any of them may have encrypted a value. */
  keyring: FieldKeyring;
  /** Run everything, then roll it all back, and report; false by default. */
  dryRun?: boolean;
}

/** What `decryptAccountFields` did, column by column: counts only, never a value. */
export type AccountFieldDecryptReport = Record<AccountFieldColumn, ColumnDecryptReport>;
