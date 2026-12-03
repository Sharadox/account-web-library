import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** One thing a program may do; `text` describes an application's own permission. */
export interface ScopeItem {
  key: string;
  text: string | null;
}

export interface ScopeListProperties {
  locale: AccountLocale;
  scope: readonly ScopeItem[];
}
