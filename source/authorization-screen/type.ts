import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** What the screen's actions answer: where to go, or why not. */
export type AuthorizationScreenAnswer =
  { status: "leave"; address: string } | { status: "refused"; reason: string; retryAfterSeconds?: number };

export interface AuthorizationScreenAccount {
  id: string;
  name: string;
  /** Without the `@`. */
  identifier: string;
  pictureUrl: string | null;
}

export interface AuthorizationScreenProperties {
  locale: AccountLocale;
  /** Asking for permission, or which account. */
  mode: "consent" | "select-account";
  client: {
    name: string;
    /** One of the company's own applications. */
    trusted: boolean;
    /** Where the answer goes (its host), which a name can't fake. */
    address: string;
  };
  accounts: AuthorizationScreenAccount[];
  /** The account permission is asked for. */
  currentId: string;
  /** What is asked for; `text` is the description of an application's own permission. */
  scope: { key: string; text: string | null }[];
  useAnotherHref: string;
  choose: (accountId: string) => Promise<AuthorizationScreenAnswer>;
  approve: (accountId: string) => Promise<AuthorizationScreenAnswer>;
  deny: () => Promise<AuthorizationScreenAnswer>;
}
