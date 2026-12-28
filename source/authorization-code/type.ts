import type { DeploymentEnvironment } from "@sharadox/account-web-library/deployment-environment/type";

/** What asking for an authorization code takes (the account is signed in and chose to sign in with the Application). */
export interface AuthorizationCodeRequest {
  accountId: string;
  applicationIdentifier: string;
  /** One of the Application's registered return addresses, exactly (or, off production, one its branch patterns stand for). */
  returnAddress: string;
  /** The PKCE challenge (RFC 7636). */
  codeChallenge: string;
  /** Only `S256`. */
  codeChallengeMethod: string;
  /**
   * The deployment issuing the code (production when not given): only off production does a branch pattern
   * (`https://*.development.<host>/<path>`) stand for a feature branch's return address.
   */
  environment?: DeploymentEnvironment;
  now?: number;
}

/** What issuing an authorization code came to. */
export type AuthorizationCodeIssue =
  { issued: true; code: string; expiresAt: Date } | { issued: false; reason: "application" | "address" | "challenge" };

/** What exchanging an authorization code takes. */
export interface AuthorizationCodeExchange {
  applicationIdentifier: string;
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
  | { exchanged: true; token: string; accessId: string }
  | { exchanged: false; reason: "application" | "secret" | "code" }
  | { exchanged: false; reason: "rate-limit"; retryAfterSeconds: number };
