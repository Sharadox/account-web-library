import type { DeclaredCommunication } from "@sharadox/account-web-library/declared-communication/type";

/** A sub-Application allowed to send its Communications through this account site. */
export interface CommunicationSendApplication {
  /** Its identifier (`sharadox-calendar-web-application`), a sub-Application of the account site's Application. */
  identifier: string;
  /** Its exact origins on this branch (`productOrigins`): the only places its Communications' addresses may lead. */
  origins: readonly string[];
  /** The declarations of its Communications (the same `declareCommunication` values it sets up): their schemas and words. */
  communications: readonly DeclaredCommunication[];
}

/** What `answerCommunicationSend` needs besides the request. */
export interface CommunicationSendOptions {
  /** The sub-Applications that may send, each with its origins and Communications; any other is refused. */
  applications: readonly CommunicationSendApplication[];
  now?: number;
}
