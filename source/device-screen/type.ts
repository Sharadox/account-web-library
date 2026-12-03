import type { AccountAnswer } from "@sharadox/account-web-library/account-action/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScopeItem } from "@sharadox/account-web-library/scope-list/type";

/** What a typed code asks for. */
export interface DeviceAsked {
  client: { name: string; trusted: boolean };
  scope: ScopeItem[];
  /** Where the request came from. */
  address: string | null;
  userAgent: string | null;
}

export interface DeviceScreenProperties {
  locale: AccountLocale;
  /** The account that would be used. */
  account: { name: string; identifier: string; pictureUrl: string | null };
  /** A code to start with, only filled in: the person compares it and continues. */
  code?: string;
  find: (code: string) => Promise<AccountAnswer<DeviceAsked>>;
  decide: (code: string, approved: boolean) => Promise<AccountAnswer>;
}
