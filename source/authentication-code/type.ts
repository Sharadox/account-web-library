/** A new Authentication Code, to send once (only its hash is stored). */
export interface CreatedAuthenticationCode {
  code: string;
  expiresAt: Date;
}

/** Whether a typed Authentication Code was right: `none` when there is no code in force (expired, used, or tried 5 times). */
export type AuthenticationCodeVerification = { valid: true } | { valid: false; reason: "none" | "incorrect" };
