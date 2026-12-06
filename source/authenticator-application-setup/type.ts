/** A setup started: the ticket to confirm it with, and the secret as a QR code address and as text. */
export interface AuthenticatorApplicationSetup {
  ticket: string;
  /** `otpauth://totp/…`, to show as a QR code. */
  uri: string;
  /** The secret in base 32, for typing in. */
  secret: string;
}

/** What confirming the setup came to. */
export type AuthenticatorApplicationConfirmation =
  { added: true; authenticationMethodId: string } | { added: false; reason: "ticket" | "incorrect" };
