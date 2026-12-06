import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";
import type { RulePenalty } from "@sharadox/account-web-library/penalty-description/type";
import type { ScreenAnswer, ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";

/** An Action an Application defines. */
export interface ApplicationActionView {
  id: string;
  key: string;
  requiresAuthentication: boolean;
}

/** An account in an Authorization Group (`accountId` only once the page has it: just added, it is known by its Identifier). */
export interface AuthorizationGroupMemberView {
  accountId?: string;
  name?: string;
  /** Without the `@`. */
  identifier: string;
}

/** An Application's Authorization Group, the keys of the Actions it grants, and its members (none listed for `index`). */
export interface AuthorizationGroupView {
  id: string;
  key: string;
  actionKeys: string[];
  members: AuthorizationGroupMemberView[];
}

/** A Rule and its Penalty. */
export interface ApplicationRuleView {
  id: string;
  key: string;
  ban: RulePenalty;
}

/** An Application its owner manages, with everything it defines (dates as ISO strings). */
export interface ApplicationDetail {
  id: string;
  key: string;
  createdAt: string;
  actions: ApplicationActionView[];
  authorizationGroups: AuthorizationGroupView[];
  rules: ApplicationRuleView[];
  returnAddresses: string[];
  hasSecret: boolean;
}

/** The server actions that change an Application (each around the account system's function of the same name). */
export interface ApplicationActions {
  defineAction: (input: {
    applicationId: string;
    key: string;
    requiresAuthentication: boolean;
  }) => Promise<ScreenAnswer>;
  deleteAction: (input: { applicationId: string; key: string }) => Promise<ScreenAnswer>;
  createAuthorizationGroup: (input: { applicationId: string; key: string }) => Promise<ScreenAnswer>;
  deleteAuthorizationGroup: (input: { applicationId: string; key: string }) => Promise<ScreenAnswer>;
  grantAction: (input: { applicationId: string; groupKey: string; actionKey: string }) => Promise<ScreenAnswer>;
  revokeAction: (input: { applicationId: string; groupKey: string; actionKey: string }) => Promise<ScreenAnswer>;
  /** Adds the account with that Identifier (without the `@`). */
  addMember: (input: { applicationId: string; groupKey: string; identifier: string }) => Promise<ScreenAnswer>;
  removeMember: (input: { applicationId: string; groupKey: string; accountId: string }) => Promise<ScreenAnswer>;
  /** `banSeconds` left out: no Ban; null: a permanent Ban; a number: a Ban that long. */
  defineRule: (input: { applicationId: string; key: string; banSeconds?: number | null }) => Promise<ScreenAnswer>;
  deleteRule: (input: { applicationId: string; key: string }) => Promise<ScreenAnswer>;
  addReturnAddress: (input: { applicationId: string; address: string }) => Promise<ScreenAnswer>;
  removeReturnAddress: (input: { applicationId: string; address: string }) => Promise<ScreenAnswer>;
  /** A new Secret, shown once (replacing any before it). */
  createSecret: (applicationId: string) => Promise<{ status: "created"; secret: string } | ScreenRefusal>;
  removeSecret: (applicationId: string) => Promise<ScreenAnswer>;
}

/** What every part of an Application's management gets. */
export interface ApplicationPartProperties {
  locale: AccountLocale;
  /** The Application: its id (for the actions) and key (for its words). */
  application: { id: string; key: string };
  /** The Application's words for its keys (`"<application key>.<key>"` or `"<key>"`). */
  words: KeyWords;
}

export interface ApplicationListProperties extends ApplicationActions {
  locale: AccountLocale;
  /** The Applications the account owns, with their details, on their way (not awaited: the list shows at once). */
  applications: Promise<ApplicationDetail[]>;
  words: KeyWords;
  createApplication: (key: string) => Promise<ScreenAnswer>;
  deleteApplication: (applicationId: string) => Promise<ScreenAnswer>;
}
