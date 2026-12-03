import type { AccountAnswer } from "@sharadox/account-web-library/account-action/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** An agent the person owns (dates as ISO strings). */
export interface AgentRow {
  id: string;
  name: string;
  identifier: string;
  createdAt: string;
  keys: { id: string; name: string; createdAt: string; lastUsedAt: string | null }[];
}

export interface AgentPanelProperties {
  locale: AccountLocale;
  /** Undefined while on its way. */
  agents?: readonly AgentRow[];
  create: (input: { name: string; identifier: string }) => Promise<AccountAnswer>;
  remove: (agentId: string) => Promise<AccountAnswer>;
  /** `publicKey` is the text typed: a P-256 JSON Web Key. */
  addKey: (agentId: string, input: { name: string; publicKey: string }) => Promise<AccountAnswer>;
  revokeKey: (agentId: string, keyId: string) => Promise<AccountAnswer>;
}
