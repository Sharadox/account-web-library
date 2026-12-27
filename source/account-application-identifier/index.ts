// The server's Application's own Actions, its Ban Role and Ban Punishment. Kept apart from the database's modules, which re-export them, so client pieces take them without kysely.

import type { AccountAction, AccountActionWay } from "@sharadox/account-web-library/account-application/type";

/**
 * The identifier of the Ban Role the server's Application is set up with: a Role like any other, prohibiting every way
 * but `BAN_EXCEPTIONS`. Nothing else in the account system treats it apart: Roles, Permissions and Prohibitions decide.
 */
export const BAN_ROLE = "ban";

/** The identifier of the Ban Punishment the server's Application is set up with (it gives the Ban Role while issued). */
export const BAN_PUNISHMENT = "ban";

const free = { requiresAuthentication: false } as const;
const authenticated = { requiresAuthentication: true } as const;

/**
 * The account system's own Actions: things, by noun identifiers, each done in some of the four ways with the
 * requirement of a recent Authentication per way. They are defined in the server's Application, permitted by its
 * Index Role, so an Access with specific Authorizations can be limited to some ways like any Application's Actions.
 */
export const ACCOUNT_ACTIONS: readonly AccountAction[] = [
  { identifier: "access", ways: { create: authenticated, read: free, delete: free } },
  { identifier: "access-type", ways: { write: authenticated } },
  { identifier: "account", ways: { read: free, delete: authenticated } },
  { identifier: "account-export", ways: { read: free } },
  { identifier: "account-key", ways: { create: free, read: free, write: free, delete: free } },
  { identifier: "account-language", ways: { read: free, write: free } },
  { identifier: "account-name", ways: { write: free } },
  { identifier: "account-punishment", ways: { read: free } },
  { identifier: "account-role", ways: { read: free } },
  { identifier: "action", ways: { write: authenticated, delete: authenticated } },
  { identifier: "application", ways: { create: authenticated, read: free, delete: authenticated } },
  { identifier: "application-account", ways: { read: free, delete: authenticated } },
  { identifier: "application-address", ways: { create: authenticated, delete: authenticated } },
  { identifier: "application-language", ways: { read: free, write: authenticated } },
  { identifier: "application-secret", ways: { create: authenticated, delete: authenticated } },
  { identifier: "authentication-method", ways: { read: free } },
  { identifier: "authentication-method-requirement", ways: { write: authenticated } },
  { identifier: "authenticator-application", ways: { create: authenticated, delete: authenticated } },
  { identifier: "authorization", ways: { read: free } },
  { identifier: "avatar", ways: { read: free, write: free, delete: free } },
  { identifier: "communication", ways: { read: free, write: free, delete: free } },
  { identifier: "communication-setting", ways: { read: free, write: free } },
  { identifier: "contact", ways: { create: authenticated, delete: authenticated } },
  { identifier: "identifier", ways: { write: authenticated } },
  { identifier: "identifier-availability", ways: { read: free } },
  { identifier: "issued-punishment", ways: { create: authenticated, read: free, delete: authenticated } },
  { identifier: "passkey", ways: { create: authenticated, delete: authenticated } },
  { identifier: "punishment", ways: { create: authenticated, delete: authenticated } },
  { identifier: "punishment-review", ways: { create: free, read: free } },
  { identifier: "punishment-review-decision", ways: { create: authenticated } },
  { identifier: "punishment-role", ways: { create: authenticated, delete: authenticated } },
  { identifier: "role", ways: { create: authenticated, delete: authenticated } },
  { identifier: "role-action", ways: { write: authenticated, delete: authenticated } },
  { identifier: "role-assignment", ways: { create: authenticated, delete: authenticated } },
  { identifier: "rule", ways: { read: free, write: authenticated, delete: authenticated } },
  { identifier: "rule-punishment", ways: { write: authenticated, delete: authenticated } },
  { identifier: "sign-in", ways: { delete: free } },
];

/**
 * The ways the Ban Role doesn't prohibit: an account under a Ban still sees its Punishments, asks for a Punishment
 * Review, downloads its data, reads and changes its Communication settings, signs out, deletes its account, and reads
 * what it may do (its Authorizations: every way's answer, so a program disables what it may not, as the screens do).
 */
export const BAN_EXCEPTIONS: readonly AccountActionWay[] = [
  { actionIdentifier: "account-punishment", way: "read" },
  { actionIdentifier: "punishment-review", way: "create" },
  { actionIdentifier: "sign-in", way: "delete" },
  { actionIdentifier: "account", way: "delete" },
  { actionIdentifier: "account-export", way: "read" },
  { actionIdentifier: "communication-setting", way: "read" },
  { actionIdentifier: "communication-setting", way: "write" },
  { actionIdentifier: "authorization", way: "read" },
];

/** Actions of earlier versions of the server's Application that setting it up deletes when it finds them. */
export const OBSOLETE_ACCOUNT_ACTIONS: readonly string[] = ["account-addition"];
