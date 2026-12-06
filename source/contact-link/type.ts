/** What linking a Contact to an account came to. */
export type ContactLink =
  | { linked: true; authenticationMethodId: string }
  /** `already`: it is the account's; `taken`: it belongs to another account. */
  | { linked: false; reason: "already" | "taken" };
