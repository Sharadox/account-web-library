/** What turning a Communication off came to (`required`: Communications about Authentication Codes stay on). */
export type CommunicationDisabling =
  { disabled: true } | { disabled: false; reason: "required" | "system-identifier-invalid" };

/** What turning a Communication back on came to. */
export interface CommunicationEnabling {
  enabled: true;
}
