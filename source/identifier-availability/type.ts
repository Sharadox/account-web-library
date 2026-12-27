import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/** Who holds an Identifier, from the point of view of an account (or of a person creating one). */
export type IdentifierStatus =
  | { status: "invalid" }
  /** Nobody: it doesn't exist yet. */
  | { status: "free" }
  /** It exists without an account, and no one else's active Punishment holds it. */
  | { status: "orphan"; identifierId: string }
  /** It is the account's own already. */
  | { status: "own"; identifierId: string }
  | { status: "taken" }
  /** It exists without an account, held by an active Punishment that isn't the asker's. */
  | { status: "punishment" };

/** Whether an Identifier can be taken. */
export type IdentifierAvailability =
  { available: true } | { available: false; reason: "invalid" | "taken" | "punishment" };

/** Who is asking: an account, and the Contacts proven so far (creating an account). */
export interface IdentifierAsker {
  /** The server's field keyring: Identifiers are looked up by their blind index. */
  keyring: FieldKeyring;
  value: string;
  accountId?: string;
  contactIds?: string[];
  now?: number;
}
