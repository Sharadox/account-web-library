import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/** What the account system's migrations are given: the server's field keyring. */
export interface AccountMigrateOptions {
  /** The keys `0020-field-encryption` encrypts with (`readFieldKeyring()`: `FIELD_ENCRYPTION_KEYS`, `FIELD_INDEX_KEY`). */
  keyring: FieldKeyring;
}
