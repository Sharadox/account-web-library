import type { FieldColumn } from "@sharadox/field-encryption-web-library/field-column/type";
import type { Words } from "@sharadox/account-web-library/account-words/type";

/** The words that turn a field registry into the pieces an Encryption area lists. */
export interface RegistryStoredDataWords {
  /** Each encrypted column's piece (`<schema>.<table>.<column>` → key): columns sharing a key are one piece. */
  columns: Readonly<Record<FieldColumn, string>>;
  /** Each piece's label, by key. */
  labels: Readonly<Record<string, Words>>;
  /** Each reason's words, by the registry's reason key (`ACCOUNT_WORDS.fieldReason`, or an application's own). */
  reasons: Readonly<Record<string, Words>>;
  /** The label of each reason for what isn't encrypted: every such column with one reason is one piece. */
  reasonLabels: Readonly<Record<string, Words>>;
}
