import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { RulePunishment } from "@sharadox/account-web-library/rule/type";
import type { ScreenAnswer, ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";

/** An Action an Application defines. */
export interface ApplicationActionView {
  id: string;
  identifier: string;
  requiresAuthentication: boolean;
}

/** An account in an Authorization Group (`accountId` only once the page has it: just added, it is known by its Identifier). */
export interface AuthorizationGroupMemberView {
  accountId?: string;
  name?: string;
  /** Without the `@`. */
  identifier: string;
}

/** An Application's Authorization Group, the identifiers of the Actions it grants, and its members (none listed for `index`). */
export interface AuthorizationGroupView {
  id: string;
  identifier: string;
  actionIdentifiers: string[];
  members: AuthorizationGroupMemberView[];
}

/** A Rule and its Punishment. */
export interface ApplicationRuleView {
  id: string;
  identifier: string;
  punishments: RulePunishment[];
}

/** A Punishment the Application issued, as its owner sees it (`listIssuedPunishments`, dates as ISO strings). */
export interface ApplicationPunishmentView {
  punishmentId: string;
  ruleIdentifier: string;
  type: string;
  createdAt: string;
  endsAt: string | null;
  identifier: string | null;
  addresses: string[];
  reviewCount: number;
}

/** An Application its owner manages, with everything it defines (dates as ISO strings). */
export interface ApplicationDetail {
  id: string;
  identifier: string;
  createdAt: string;
  actions: ApplicationActionView[];
  authorizationGroups: AuthorizationGroupView[];
  rules: ApplicationRuleView[];
  returnAddresses: string[];
  hasSecret: boolean;
  /** The languages it speaks, English first. */
  languages: string[];
  /** The Punishments it issued, newest first. */
  punishments: ApplicationPunishmentView[];
}

/** The server actions that change an Application (each around the account system's function of the same name). */
export interface ApplicationActions {
  defineAction: (input: {
    applicationId: string;
    identifier: string;
    requiresAuthentication: boolean;
  }) => Promise<ScreenAnswer>;
  deleteAction: (input: { applicationId: string; identifier: string }) => Promise<ScreenAnswer>;
  createAuthorizationGroup: (input: { applicationId: string; identifier: string }) => Promise<ScreenAnswer>;
  deleteAuthorizationGroup: (input: { applicationId: string; identifier: string }) => Promise<ScreenAnswer>;
  grantAction: (input: {
    applicationId: string;
    groupIdentifier: string;
    actionIdentifier: string;
  }) => Promise<ScreenAnswer>;
  revokeAction: (input: {
    applicationId: string;
    groupIdentifier: string;
    actionIdentifier: string;
  }) => Promise<ScreenAnswer>;
  /** Adds the account with that Identifier (without the `@`). */
  addMember: (input: { applicationId: string; groupIdentifier: string; identifier: string }) => Promise<ScreenAnswer>;
  removeMember: (input: { applicationId: string; groupIdentifier: string; accountId: string }) => Promise<ScreenAnswer>;
  /** `banSeconds` left out: no Ban; null: a permanent Ban; a number: a Ban that long. */
  defineRule: (input: {
    applicationId: string;
    identifier: string;
    punishments: RulePunishment[];
  }) => Promise<ScreenAnswer>;
  deleteRule: (input: { applicationId: string; identifier: string }) => Promise<ScreenAnswer>;
  addReturnAddress: (input: { applicationId: string; address: string }) => Promise<ScreenAnswer>;
  removeReturnAddress: (input: { applicationId: string; address: string }) => Promise<ScreenAnswer>;
  /** Declares the languages it speaks (English always). */
  setLanguages: (input: { applicationId: string; languages: string[] }) => Promise<ScreenAnswer>;
  /** Issues the Punishments of one of its Rules to the account with that Identifier (without the `@`). */
  issuePunishment: (input: {
    applicationId: string;
    ruleIdentifier: string;
    identifier: string;
  }) => Promise<ScreenAnswer>;
  /** Lifts a Punishment it issued: deleted for good. */
  liftPunishment: (input: { applicationId: string; punishmentId: string }) => Promise<ScreenAnswer>;
  /** A new Secret, shown once (replacing any before it). */
  createSecret: (applicationId: string) => Promise<{ status: "created"; secret: string } | ScreenRefusal>;
  removeSecret: (applicationId: string) => Promise<ScreenAnswer>;
}

/** What every part of an Application's management gets. */
export interface ApplicationPartProperties {
  locale: AccountLocale;
  /** The Application: its id (for the actions) and identifier (for its words). */
  application: { id: string; identifier: string };
  /** The Application's words for its identifiers (`"<application identifier>.<identifier>"` or `"<identifier>"`). */
  words: IdentifierWords;
}

export interface ApplicationListProperties extends ApplicationActions {
  locale: AccountLocale;
  /** The Applications the account owns, with their details, on their way (not awaited: the list shows at once). */
  applications: Promise<ApplicationDetail[]>;
  words: IdentifierWords;
  createApplication: (identifier: string) => Promise<ScreenAnswer>;
  deleteApplication: (applicationId: string) => Promise<ScreenAnswer>;
}
