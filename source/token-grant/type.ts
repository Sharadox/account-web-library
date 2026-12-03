export interface CodeExchange {
  /** The client, already proved to be itself. */
  clientId: string;
  code: string;
  redirectAddress: string;
  codeVerifier: string;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

export interface TokenRefresh {
  /** The client, already proved to be itself. */
  clientId: string;
  refreshToken: string;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

export interface GrantedTokens {
  granted: true;
  grantId: string;
  accountId: string;
  sessionId: string | null;
  signedInAt: Date | null;
  /** For the ID token; null when refreshing. */
  nonce: string | null;
  scope: string[];
  accessToken: string;
  /** Null when the access can't be renewed. */
  refreshToken: string | null;
  expiresInSeconds: number;
}

/** Never says why, so nothing can be learned from trying. */
export type TokenGrantResult = GrantedTokens | { granted: false; error: "invalid_grant" };
