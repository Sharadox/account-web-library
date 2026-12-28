import type { CommunicationContent } from "@sharadox/account-web-library/contact-channel/type";
import type { DeclaredCommunicationContent } from "@sharadox/account-web-library/declared-communication/type";

/**
 * What putting a Communication in an account's bell came to (`disabled`: turned off there, or never sent there;
 * `application-account`: the account has no Application Account in that Application).
 */
export type ApplicationCommunicationCreate =
  | { created: true; applicationCommunicationId: string }
  | { created: false; reason: "disabled" | "system-identifier-invalid" | "application-account" };

/** A Communication in an account's bell: unread while `readAt` is null. Its words come from internationalization, by identifier. */
export interface ApplicationCommunication {
  id: string;
  /** The Application it is in (the bell shows its parent's and sub-Applications' too): its words are that Application's. */
  applicationIdentifier: string;
  identifier: string;
  createdAt: Date;
  readAt: Date | null;
}

/** What marking a Communication of the bell read came to (`none`: not the account's, or no such one). */
export type ApplicationCommunicationReading = { read: true } | { read: false; reason: "none" };

/** What deleting a Communication of the bell came to. */
export type ApplicationCommunicationDelete = { deleted: true } | { deleted: false; reason: "none" };

/** What sending a Communication to an account takes. */
export interface CommunicationSend {
  accountId: string;
  /** One of the account system's own, or one an Application declared (`declaredCommunicationContent`). */
  content: CommunicationContent | DeclaredCommunicationContent;
  /**
   * The Application whose bell entry it is (the server's own by default; a sub-Application sending its own through
   * `answerCommunicationSend`), its words that Application's.
   */
  applicationIdentifier?: string;
  /**
   * Where this sending may go (both by default): the bell (`application`), the Emails (`contacts`). It only narrows:
   * each still goes only where the account's own Communication settings allow.
   */
  channels?: CommunicationChannels;
  /** Contacts not to send it to (the Email just added, told by its own code). */
  exceptContactIds?: readonly string[];
  now?: number;
}

/** Which types one sending may go on: the bell in the Application, the Emails to the account's Contacts. */
export interface CommunicationChannels {
  application: boolean;
  contacts: boolean;
}

/** Where a Communication went: in the bell or not, and to how many Contacts. */
export interface CommunicationSent {
  application: boolean;
  contacts: number;
}
