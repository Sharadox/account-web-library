import type { AccountAnswer } from "@sharadox/account-web-library/account-action/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScopeItem } from "@sharadox/account-web-library/scope-list/type";

/** A program that may use the account (dates as ISO strings). */
export interface ConnectedRow {
  id: string;
  client: { name: string; trusted: boolean };
  scope: ScopeItem[];
  createdAt: string;
  lastUsedAt: string | null;
  endsWithSignIn: boolean;
}

export interface ConnectedPanelProperties {
  locale: AccountLocale;
  /** Undefined while on its way. */
  connected?: readonly ConnectedRow[];
  disconnect: (id: string) => Promise<AccountAnswer>;
}
