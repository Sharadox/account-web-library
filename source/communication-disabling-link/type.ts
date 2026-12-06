/** What a ticket in a link carries: whose Communication, and which. */
export interface CommunicationDisablingTicket {
  accountId: string;
  identifier: string;
}

/**
 * What following a link came to: the Communication is off, or why not (`ticket`: broken, expired or for an account
 * that is gone; `required`: Communications about Authentication Codes stay on).
 */
export type CommunicationLinkDisabling =
  | { disabled: true; identifier: string }
  | { disabled: false; reason: "ticket" | "required" | "system-identifier-invalid" };
