/** What turning a Communication off came to (`required`: a required Communication, such as Authentication Codes, stays on). */
export type CommunicationDisabling =
  { disabled: true } | { disabled: false; reason: "required" | "system-identifier-invalid" };

/** What turning a Communication back on came to. */
export interface CommunicationEnabling {
  enabled: true;
}
