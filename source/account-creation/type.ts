/** What a new account is made of. */
export interface AccountCreation {
  name: string;
  identifier: string;
  /** The proven Contact (its Authentication Code), the account's first Contact Authentication Method. */
  contactId: string;
  /** The Application whose Index Authorization Group the account joins (when it exists). */
  applicationIdentifier?: string;
  now?: number;
}

/** What creating an account came to. */
export type AccountCreationResult =
  | { created: true; accountId: string; identifierId: string; authenticationMethodId: string }
  | {
      created: false;
      reason: "name" | "identifier-invalid" | "identifier-taken" | "identifier-punishment" | "contact-taken";
    };
