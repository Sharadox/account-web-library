import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import type { Challenge, Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

/** One method to prove, as the browser gets it (`AuthenticationChoice` with ISO dates). */
export interface AuthenticationScreenMethod {
  /** Names the method within this Authentication only. */
  reference: string;
  type: "email" | "authenticator-application" | "passkey";
  /** The Email, in full or hinted; empty for an Authenticator Application or a passkey. */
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
  /** Sign In With a Passkey's options, when the start asked for them (the ceremony then begins at once). */
  passkeyOptions?: PublicKeyCredentialRequestOptionsJSON;
}

/** How the person identifies the Account: by Identifier, by Email, or by a passkey (Sign In With a Passkey). */
export type AuthenticationIdentification =
  { type: "identifier"; value: string } | { type: "email"; address: string } | { type: "passkey" };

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

/** The method proven, with the new view (and, proven by a passkey, its account's id), or refused. */
export type AuthenticationProofAnswer =
  { status: "proven"; view: AuthenticationScreenView; accountId?: string } | AuthenticationRefusal;

/** A passkey method's options for the browser's ceremony (`startAuthenticationPasskey`), or refused. */
export type AuthenticationPasskeyAnswer =
  { status: "started"; options: PublicKeyCredentialRequestOptionsJSON } | AuthenticationRefusal;

/** Signed in (the site keeps the new Access's token in its cookie), the Action's Access authenticated, or refused. */
export type AuthenticationCompleteAnswer =
  { status: "signed-in" } | { status: "authenticated" } | AuthenticationRefusal;

/** Whether an Identifier can be taken by the Account being created. */
export type AuthenticationAvailabilityAnswer = { available: true } | { available: false; reason: string };

/** The Account created and signed in, or refused. */
export type AuthenticationCreateAnswer = { status: "created" } | AuthenticationRefusal;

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
  /**
   * `startAuthenticationPasskey` (with the visitor's address): a passkey method's options. Given, the screen offers
   * Sign In With a Passkey and the account's passkeys; without it, no passkey can be used.
   */
  startPasskey?: (request: {
    ticket: string;
    reference: string;
    solution: Solution;
  }) => Promise<AuthenticationPasskeyAnswer>;
  /** `proveAuthenticationMethod`: an Email's or Authenticator Application's `code`, or a passkey's `response`. */
  prove: (proof: {
    ticket: string;
    reference: string;
    code?: string;
    response?: unknown;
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
  }) => Promise<AuthenticationCompleteAnswer>;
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
  }) => Promise<AuthenticationCreateAnswer>;
}

export interface AuthenticationScreenProperties extends AuthenticationScreenActions {
  locale: AccountLocale;
  /** Where to go once done (the page that sent the person here). */
  returnAddress: string;
  /** The Rules, linked under Create Account. */
  rulesHref?: string;
  /**
   * Called when a passkey that gives PRF proves the account: its PRF output (32 bytes, which opens the account's
   * encrypted data) and the account's id. The output is held in memory only and never sent; the site hands it to its
   * end-to-end encryption.
   */
  onPasskeyUnlock?: (prfOutput: Uint8Array, accountId: string) => void;
}
