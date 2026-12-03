export interface AuthorizationCodeOptions {
  clientId: string;
  accountId: string;
  /** The sign-in it comes from (the `sid`): signing out there ends it. Null when it must outlive the sign-in. */
  sessionId: string | null;
  signedInAt: Date | null;
  scope: string[];
  redirectAddress: string;
  codeChallenge: string;
  nonce: string | null;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}
