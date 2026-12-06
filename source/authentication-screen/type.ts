import type { Challenge, Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** One method to prove, as the browser gets it (`AuthenticationChoice` with ISO dates). */
export interface AuthenticationScreenMethod {
  /** Names the method within this Authentication only. */
  reference: string;
  kind: "email" | "authenticator-application";
  /** The Email, in full or hinted; empty for an Authenticator Application. */
  hint: string;
  required: boolean;
  proven: boolean;
  /** When the code sent last expires, and when another may be sent (ISO dates). */
  expiresAt?: string;
  resendAt?: string;
}

/** What the screen shows (`AuthenticationView` with ISO dates: `authenticationScreenView`). */
export interface AuthenticationScreenView {
  /** The sealed state, sent back with every action. */
  ticket: string;
  step: "methods" | "create-account" | "complete";
  /** Prove every method listed, or any one of them. */
  rule: "all" | "any";
  methods: AuthenticationScreenMethod[];
}

/** How the person identifies the Account. */
export type AuthenticationIdentification = { kind: "identifier"; value: string } | { kind: "email"; address: string };

/** Why an action was refused (the reasons `explainRefusal` words; `ticket` starts again). */
export interface AuthenticationRefusal {
  status: "refused";
  reason: string;
  retryAfterSeconds?: number;
}

/** The Authentication started (its first view), or refused. */
export type AuthenticationStartAnswer = { status: "started"; view: AuthenticationScreenView } | AuthenticationRefusal;

/** A code on its way, with the new view and its times (ISO dates), or refused. */
export type AuthenticationCodeAnswer =
  { status: "sent"; view: AuthenticationScreenView; expiresAt: string; resendAt: string } | AuthenticationRefusal;

/** The method proven, with the new view, or refused. */
export type AuthenticationProofAnswer = { status: "proven"; view: AuthenticationScreenView } | AuthenticationRefusal;

/** Signed in (the site keeps the new Access's token in its cookie), the Action's Access authenticated, or refused. */
export type AuthenticationCompletionAnswer =
  { status: "signed-in" } | { status: "authenticated" } | AuthenticationRefusal;

/** Whether an Identifier can be taken by the Account being created. */
export type AuthenticationAvailabilityAnswer = { available: true } | { available: false; reason: string };

/** The Account created and signed in, or refused. */
export type AuthenticationCreationAnswer = { status: "created" } | AuthenticationRefusal;

/**
 * The site's server actions around the Authentication functions (`deliver` and tokens stay on the server). Every one
 * but `challenge` carries a `solution`: one of the page's proof-of-work solutions, each used once
 * (`useSolutions`), which the server function checks first (refused `proof` without a valid one).
 */
export interface AuthenticationScreenActions {
  /** `issueChallenge`: a new challenge at every call (the page keeps several solved ahead). */
  challenge: () => Promise<Challenge>;
  /** `startAuthentication`. */
  start: (request: {
    identification: AuthenticationIdentification;
    solution: Solution;
  }) => Promise<AuthenticationStartAnswer>;
  /**
   * `startActionAuthentication` for the signed-in Access: an Action's Authentication. Given, the screen starts it at
   * once (no buttons to pick how to identify the Account, no box about the Access's lifetime); without it, the screen
   * signs in or creates an Account.
   */
  startAction?: (request: { solution: Solution }) => Promise<AuthenticationStartAnswer>;
  /** `requestAuthenticationCode` (then `deliver()` after answering). */
  requestCode: (request: {
    ticket: string;
    reference: string;
    solution: Solution;
  }) => Promise<AuthenticationCodeAnswer>;
  /** `proveAuthenticationMethod`. */
  prove: (proof: {
    ticket: string;
    reference: string;
    code: string;
    solution: Solution;
  }) => Promise<AuthenticationProofAnswer>;
  /**
   * `completeAuthentication` (sets the Access cookie when signed in). `deleteAfterThirtyDays`: the box under the
   * Identifier or Email (always false for an Action's Authentication, which makes no Access).
   */
  complete: (completion: {
    ticket: string;
    solution: Solution;
    deleteAfterThirtyDays: boolean;
  }) => Promise<AuthenticationCompletionAnswer>;
  /** `authenticationIdentifierAvailability` (each check spends a solution). */
  identifierAvailability: (asked: {
    ticket: string;
    value: string;
    solution: Solution;
  }) => Promise<AuthenticationAvailabilityAnswer>;
  /** `createAccountFromAuthentication` (sets the Access cookie). */
  createAccount: (creation: {
    ticket: string;
    name: string;
    identifier: string;
    solution: Solution;
    deleteAfterThirtyDays: boolean;
  }) => Promise<AuthenticationCreationAnswer>;
}

export interface AuthenticationScreenProperties extends AuthenticationScreenActions {
  locale: AccountLocale;
  /** Where to go once done (the page that sent the person here). */
  returnAddress: string;
  /** The Rules, linked under Create Account. */
  rulesHref?: string;
}
