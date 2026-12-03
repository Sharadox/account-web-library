import type { GrantedTokens } from "@sharadox/account-web-library/token-grant/type";

export interface DeviceAuthorizationStart {
  clientId: string;
  scope: string[];
  /** Where the request came from, shown to the person. */
  address: string | null;
  userAgent: string | null;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

export interface DeviceAuthorizationStarted {
  /** The program's own, secret. */
  deviceCode: string;
  /** What the person types (`BCDF-GHJK`). */
  userCode: string;
  expiresInSeconds: number;
  /** How long the program waits between asking. */
  intervalSeconds: number;
}

export type DeviceRefusal = { reason: "unknown" } | { reason: "rate-limit"; retryAfterSeconds: number };

export type DeviceAuthorizationFound =
  | {
      found: true;
      client: { name: string; trusted: boolean };
      scope: string[];
      address: string | null;
      userAgent: string | null;
    }
  | ({ found: false } & DeviceRefusal);

export type DeviceDecision = { decided: true } | ({ decided: false } & DeviceRefusal);

export type DeviceExchange =
  | GrantedTokens
  | {
      granted: false;
      error: "authorization_pending" | "slow_down" | "access_denied" | "expired_token" | "invalid_grant";
    };
