/** Where a Communication is turned off or on: in an Application (its bell), or for one of the account's Contacts. */
export type CommunicationTarget =
  { type: "application"; applicationId: string } | { type: "contact"; contactId: string };

/** Whose Communication, which, and where. */
export type CommunicationSetting = { accountId: string; identifier: string } & CommunicationTarget;

/**
 * What turning a Communication off came to (`required`: Authentication Codes stay on; `contact`: not a Contact of the
 * account; `application-account`: the account has no Application Account in that Application).
 */
export type CommunicationDisabling =
  | { disabled: true }
  | { disabled: false; reason: "required" | "system-identifier-invalid" | "contact" | "application-account" };

/** What turning a Communication back on came to. */
export type CommunicationEnabling = { enabled: true } | { enabled: false; reason: "contact" | "application-account" };
