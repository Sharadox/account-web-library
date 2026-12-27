import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/** What a new account is made of. */
export interface AccountCreate {
  /** The server's field keyring: the Name, Identifier and Email are stored encrypted. */
  keyring: FieldKeyring;
  name: string;
  identifier: string;
  /** The proven Contact (its Authentication Code), the account's first Contact Authentication Method. */
  contactId: string;
  /** The Application whose Index Role the account joins (when it exists). */
  applicationIdentifier?: string;
  now?: number;
}

/** What creating an account came to. */
export type AccountCreateResult =
  | { created: true; accountId: string; identifierId: string; authenticationMethodId: string }
  | {
      created: false;
      reason: "name" | "identifier-invalid" | "identifier-taken" | "identifier-punishment" | "contact-taken";
    };
