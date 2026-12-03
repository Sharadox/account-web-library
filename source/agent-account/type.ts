export interface AgentRequest {
  /** The person it belongs to. */
  ownerId: string;
  name: string;
  /** Without the `@`. */
  identifier: string;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

export type AgentResult =
  | { created: true; agentId: string }
  | {
      created: false;
      reason: "name-invalid" | "identifier-invalid" | "identifier-taken" | "too-many" | "no-account";
    };

export interface AgentKeyRequest {
  ownerId: string;
  agentId: string;
  /** What the person calls it. */
  name: string;
  /** A P-256 JSON Web Key, the public half only. */
  publicKey: unknown;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

export type AgentKeyResult =
  { added: true; keyId: string } | { added: false; reason: "name-invalid" | "key-invalid" | "no-agent" | "too-many" };

export interface AgentView {
  id: string;
  name: string;
  identifier: string;
  createdAt: Date;
  keys: { id: string; name: string; createdAt: Date; lastUsedAt: Date | null }[];
}
