/** A Contact with its Email. */
export interface EmailContact {
  contactId: string;
  /** Lowercase. */
  address: string;
}

/** A Contact with its Email, and the account it belongs to (null: none yet). */
export interface FoundEmailContact extends EmailContact {
  accountId: string | null;
}
