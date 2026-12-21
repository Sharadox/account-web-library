import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ActionWays, DefinedActionWay } from "@sharadox/account-web-library/action/type";
import type { Effect, RoleAction } from "@sharadox/account-web-library/role/type";
import type { RulePunishment } from "@sharadox/account-web-library/rule/type";
import type { Way } from "@sharadox/account-web-library/way/type";
import type { ScreenAnswer, ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageMore, PageRead } from "@sharadox/account-web-library/paged-list/type";

/** An Action an Application defines, with its ways. */
export interface ApplicationActionView {
  id: string;
  identifier: string;
  /** In the order create, read, write, delete. */
  ways: DefinedActionWay[];
}

/** An account given a Role by hand (`accountId` only once the page has it: just added, it is known by its Identifier). */
export interface RoleMemberView {
  accountId?: string;
  name?: string;
  /** Without the `@`. */
  identifier: string;
}

/** An Application's Role, its links to ways of Actions, and the first page of the accounts given it by hand (none listed for `index`). */
export interface RoleView {
  id: string;
  identifier: string;
  /**
   * It is the Application's Index Role (`listApplicationRoles`' `index`); left out, a Role whose identifier is
   * `index` counts as it (the server's Application's).
   */
  index?: boolean;
  actions: RoleAction[];
  members: Page<RoleMemberView>;
}

/** A Rule and the Punishments it carries. */
export interface ApplicationRuleView {
  id: string;
  identifier: string;
  punishments: RulePunishment[];
}

/** A Punishment an Application defines and the Roles it gives (`listPunishments`). */
export interface ApplicationPunishmentView {
  id: string;
  identifier: string;
  roleIdentifiers: string[];
}

/** A Punishment the Application issued, as its owner sees it (`listIssuedPunishments`, dates as ISO strings). */
export interface ApplicationIssuedPunishmentView {
  issuedPunishmentId: string;
  punishmentIdentifier: string;
  ruleIdentifier: string;
  createdAt: string;
  endsAt: string | null;
  identifier: string | null;
  addresses: string[];
  reviewCount: number;
}

/** An Application its owner manages, with the first page of each list it defines (dates as ISO strings). */
export interface ApplicationDetail {
  id: string;
  identifier: string;
  createdAt: string;
  actions: Page<ApplicationActionView>;
  roles: Page<RoleView>;
  punishments: Page<ApplicationPunishmentView>;
  rules: Page<ApplicationRuleView>;
  returnAddresses: Page<string>;
  hasSecret: boolean;
  /** The languages it speaks, English first (never more than the system knows: not paged). */
  languages: string[];
  /** The Punishments it issued, newest first. */
  issuedPunishments: Page<ApplicationIssuedPunishmentView>;
}

/** Reads the next page of one of an Application's lists (server actions around the list functions). */
type ApplicationPageRead<Item> = (input: { applicationId: string; cursor: string }) => Promise<Page<Item>>;

/** The server actions that read the next page of each of an Application's lists. */
export interface ApplicationPageReads {
  readActionPage: ApplicationPageRead<ApplicationActionView>;
  readRolePage: ApplicationPageRead<RoleView>;
  readRoleMemberPage: (input: {
    applicationId: string;
    roleIdentifier: string;
    cursor: string;
  }) => Promise<Page<RoleMemberView>>;
  readPunishmentPage: ApplicationPageRead<ApplicationPunishmentView>;
  readRulePage: ApplicationPageRead<ApplicationRuleView>;
  readIssuedPunishmentPage: ApplicationPageRead<ApplicationIssuedPunishmentView>;
  readReturnAddressPage: ApplicationPageRead<string>;
}

/** A part of an Application's management that lists one of its paged lists. */
export interface PagedPartProperties {
  /** The list's end (`usePagedList`): its mark, and a skeleton while the next page is on its way. */
  more?: PageMore;
}

/** The server actions that change an Application (each around the account system's function of the same name). */
export interface ApplicationActions {
  /** Defines an Action with exactly these ways (at least one). */
  defineAction: (input: { applicationId: string; identifier: string; ways: ActionWays }) => Promise<ScreenAnswer>;
  deleteAction: (input: { applicationId: string; identifier: string }) => Promise<ScreenAnswer>;
  createRole: (input: { applicationId: string; identifier: string }) => Promise<ScreenAnswer>;
  deleteRole: (input: { applicationId: string; identifier: string }) => Promise<ScreenAnswer>;
  /** Makes a Role permit or prohibit a way of an Action. */
  setRoleAction: (input: {
    applicationId: string;
    roleIdentifier: string;
    actionIdentifier: string;
    way: Way;
    effect: Effect;
  }) => Promise<ScreenAnswer>;
  /** Makes a Role neither permit nor prohibit a way of an Action. */
  deleteRoleAction: (input: {
    applicationId: string;
    roleIdentifier: string;
    actionIdentifier: string;
    way: Way;
  }) => Promise<ScreenAnswer>;
  /** Gives the Role to the account with that Identifier (without the `@`). */
  addAccountRole: (input: {
    applicationId: string;
    roleIdentifier: string;
    identifier: string;
  }) => Promise<ScreenAnswer>;
  removeAccountRole: (input: {
    applicationId: string;
    roleIdentifier: string;
    accountId: string;
  }) => Promise<ScreenAnswer>;
  createPunishment: (input: { applicationId: string; identifier: string }) => Promise<ScreenAnswer>;
  deletePunishment: (input: { applicationId: string; identifier: string }) => Promise<ScreenAnswer>;
  addPunishmentRole: (input: {
    applicationId: string;
    punishmentIdentifier: string;
    roleIdentifier: string;
  }) => Promise<ScreenAnswer>;
  removePunishmentRole: (input: {
    applicationId: string;
    punishmentIdentifier: string;
    roleIdentifier: string;
  }) => Promise<ScreenAnswer>;
  /** Defines a Rule carrying exactly these Punishments, each for a duration in seconds or permanently (null). */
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
  liftPunishment: (input: { applicationId: string; issuedPunishmentId: string }) => Promise<ScreenAnswer>;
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

export interface ApplicationListProperties extends ApplicationActions, ApplicationPageReads {
  locale: AccountLocale;
  /** The first page of the Applications the account owns, with their details, on its way (not awaited: the list shows at once). */
  applications: Promise<Page<ApplicationDetail>>;
  /** Reads the next page of Applications. */
  readApplicationPage: PageRead<ApplicationDetail>;
  words: IdentifierWords;
  createApplication: (identifier: string) => Promise<ScreenAnswer>;
  deleteApplication: (applicationId: string) => Promise<ScreenAnswer>;
}
