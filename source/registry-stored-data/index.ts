import type { FieldRegistry } from "@sharadox/field-encryption-web-library/field-registry/type";
import type { StoredData } from "@sharadox/account-web-library/account-stored-data/type";
import type { Words } from "@sharadox/account-web-library/account-words/type";
import type { RegistryStoredDataWords } from "@sharadox/account-web-library/registry-stored-data/type";

/** The value, or a thrown error naming what is missing. */
const required = <Value>(value: Value | undefined, missing: string): Value => {
  if (value === undefined) throw new Error(missing);
  return value;
};

/**
 * The pieces an Encryption area lists (`StoredDataList`), made from a field registry, so the list and the stored
 * columns' protection have one source: every encrypted column belongs to the piece its `columns` key names, and every
 * column left readable to the piece of its reason. Each piece comes once, where the registry first names it, with its
 * reason's words. Throws when a column, a label or a reason's words are missing, so nothing stored goes unlisted.
 *
 * @example
 * const fields = registryStoredData(PLATFORM_FIELD_REGISTRY, { columns, labels, reasons, reasonLabels });
 */
export function registryStoredData(
  registry: FieldRegistry,
  { columns, labels, reasons, reasonLabels }: RegistryStoredDataWords,
): StoredData[] {
  const pieces = new Map<string, StoredData>();
  for (const entry of registry.entries) {
    const column = `${entry.schema}.${entry.table}.${entry.column}`;
    const reason: Words | undefined =
      entry.reason === undefined
        ? undefined
        : required(reasons[entry.reason], `the reason ${entry.reason} has no words`);
    const piece: StoredData =
      entry.protection === "none"
        ? {
            key: entry.reason,
            label: required(reasonLabels[entry.reason], `the reason ${entry.reason} has no label`),
            protection: "none",
            reason,
          }
        : (() => {
            const key = required(columns[column], `${column} has no label`);
            const label = required(labels[key], `${column} has no label`);
            return reason === undefined
              ? { key, label, protection: entry.protection }
              : { key, label, protection: entry.protection, reason };
          })();
    if (!pieces.has(piece.key)) pieces.set(piece.key, piece);
  }
  return [...pieces.values()];
}
