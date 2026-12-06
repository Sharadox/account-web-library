/** What asking for an authorization code takes (the account is signed in and chose to sign in with the Application). */
export interface AuthorizationCodeRequest {
  accountId: string;
  applicationKey: string;
  /** One of the Application's registered return addresses, exactly. */
  returnAddress: string;
  /** The PKCE challenge (RFC 7636). */
  codeChallenge: string;
  /** Only `S256`. */
  codeChallengeMethod: string;
  now?: number;
}

/** What issuing an authorization code came to. */
export type AuthorizationCodeIssue =
  { issued: true; code: string; expiresAt: Date } | { issued: false; reason: "application" | "address" | "challenge" };

/** What exchanging an authorization code takes. */
export interface AuthorizationCodeExchange {
  applicationKey: string;
  code: string;
  /** The PKCE verifier behind the challenge. */
  codeVerifier: string;
  /** Required when the Application has a secret. */
  applicationSecret?: string;
  /** The requester's IP address, for the rate limit. */
  clientAddress: string;
  now?: number;
}

/** What exchanging an authorization code came to: an Access for the Application. */
export type AuthorizationCodeExchangeResult =
  | { exchanged: true; token: string; accessId: string; expiresAt: Date }
  | { exchanged: false; reason: "application" | "secret" | "code" }
  | { exchanged: false; reason: "rate-limit"; retryAfterSeconds: number };
