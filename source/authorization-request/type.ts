/** A client asking for a person to sign in, checked. */
export interface AuthorizationRequest {
  client: { id: string; key: string; name: string; trusted: boolean };
  /** One of the client's own addresses, exactly. */
  redirectAddress: string;
  scope: string[];
  state: string | null;
  nonce: string | null;
  codeChallenge: string;
  prompt: AuthorizationPrompt[];
  /** How old the sign-in may be; null for any age. */
  maximumAgeSeconds: number | null;
}

export type AuthorizationPrompt = "none" | "login" | "consent" | "select_account";

/**
 * Without `redirect`, the address could not be trusted: show the error here, and send the person nowhere. With it,
 * send them back there with the error.
 */
export type AuthorizationRequestReading =
  | { valid: true; request: AuthorizationRequest }
  | {
      valid: false;
      error: "invalid_request" | "unsupported_response_type" | "invalid_scope";
      redirect?: { address: string; state: string | null };
    };
