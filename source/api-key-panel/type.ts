import type { AccountAnswer } from "@sharadox/account-web-library/account-action/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScopeItem } from "@sharadox/account-web-library/scope-list/type";

/** A working key (dates as ISO strings); never the key itself. */
export interface ApiKeyRow {
  id: string;
  name: string;
  scope: ScopeItem[];
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
}

export interface ApiKeyPanelProperties {
  locale: AccountLocale;
  /** Undefined while on its way. */
  keys?: readonly ApiKeyRow[];
  /** What the account may allow a key to do. */
  available?: readonly ScopeItem[];
  create: (input: { name: string; scope: string[]; days: number }) => Promise<AccountAnswer<{ key: string }>>;
  revoke: (id: string) => Promise<AccountAnswer>;
}
