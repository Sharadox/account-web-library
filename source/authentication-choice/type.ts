import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";
import type { AuthenticationMethod } from "@sharadox/account-web-library/authentication-method/type";

/** One method the page offers: what to show, never an id (references are per Authentication). */
export interface AuthenticationChoice {
  reference: string;
  type: "email" | "authenticator-application" | "passkey";
  /** The Email, in full or hinted (`a•••@g•••.com`) before the account is signed in; empty for a Device. */
  hint: string;
  /** Whether it must be proven (`rule` "all"). */
  required: boolean;
  proven: boolean;
  /** When a code was last sent to it, when that code expires, and when another may be sent. */
  sentAt?: Date;
  expiresAt?: Date;
  resendAt?: Date;
}

/** What the page shows: the next step, the rule (prove all the methods listed, or any one), and the methods. */
export interface AuthenticationView {
  ticket: string;
  step: "methods" | "create-account" | "complete";
  rule: "all" | "any";
  methods: AuthenticationChoice[];
  /** A passkey sign-in's options, when the start already asked for one (`startAuthentication` with a passkey). */
  passkeyOptions?: PublicKeyCredentialRequestOptionsJSON;
}

/** What a choice stands for, on the server only. */
export type AuthenticationSubject =
  /** An unknown Identifier's made-up method, keyed by the Identifier (see `authenticationChoices`). */
  | { type: "decoy"; key: string }
  /** The Email typed to identify the account, before its account is known. */
  | { type: "identifying-email"; address: string }
  /** Any passkey of the relying party, before its account is known (a discoverable sign-in). */
  | { type: "discoverable-passkey" }
  | { type: "method"; method: AuthenticationMethod };

/** A choice with what it stands for. */
export interface ResolvedChoice extends AuthenticationChoice {
  subject: AuthenticationSubject;
}

/** The choices of an Authentication, its rule and step. */
export interface AuthenticationChoices {
  step: AuthenticationView["step"];
  rule: AuthenticationView["rule"];
  choices: ResolvedChoice[];
}
