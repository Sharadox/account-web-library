export interface ApiKeyRequest {
  accountId: string;
  /** What the person calls it. */
  name: string;
  /** Permissions, of any applications (`platform.job.read`). */
  scope: string[];
  /** How long it works: 1 to 90. */
  days: number;
  /** Starts every key, so leaked ones are recognized (`lpd_key_`). */
  prefix: string;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

export type ApiKeyResult =
  /** `key` is shown once and never again. */
  | { created: true; keyId: string; key: string; expiresAt: Date }
  | { created: false; reason: "name-invalid" | "scope" | "days" | "escalation" | "too-many" | "no-account" };

export interface ApiKeyView {
  id: string;
  name: string;
  scope: string[];
  createdAt: Date;
  expiresAt: Date;
  lastUsedAt: Date | null;
}
